/**
 * 统一插件沙箱 Runner（三方言）
 *
 * 每个插件一个 Worker 实例（独立 realm，天然隔离），消息协议见
 * workers/pluginSandbox.worker.ts。方言差异已全部收敛在 worker 的
 * 适配层，本层只负责：实例缓存、调用编排、MediaSource 归一校验。
 */
import { cloneDeep } from 'lodash';

import type { SongResult } from '@/types/music';
import type {
  MusicSourcePlugin,
  MusicSourcePluginDialect,
  MusicSourcePluginMeta,
  MusicSourcePluginVar,
  PluginMediaSource
} from '@/types/musicSourcePlugin';
import { isAndroidApp } from '@/utils';
import { catalogTitle, matchMusicFreeItem, musicCatalog } from '@/utils/musicFreeMatch';
import { parseMusicFreeVars, parseMusicSourcePluginMeta } from '@/utils/musicSourcePlugin';

import {
  getMusicFreeQualityLadder,
  inferPluginAudioFormat,
  validatePluginMediaSource
} from '../musicSourcePluginProtocol';
import { checkSourceAbort } from './abort';
import { readPluginScript } from './scriptStorage';
import { cancelMusicSourceHttp, requestMusicSourceHttp } from './transport';

type WorkerInitializeMessage = {
  type: 'initialize';
  script: string;
  dialect: MusicSourcePluginDialect;
  scriptInfo: MusicSourcePluginMeta;
};

type WorkerInvokeMessage = {
  type: 'invoke';
  callId: string;
  method: string;
  args: unknown[];
  userVars: Record<string, string>;
};

type WorkerHttpResponseMessage = {
  type: 'http-response';
  requestId: string;
  response: unknown;
  error?: string;
};

type RunnerToWorkerMessage =
  WorkerInitializeMessage | WorkerInvokeMessage | WorkerHttpResponseMessage;

export type SandboxPluginRuntime = {
  platform?: string;
  name?: string;
  version?: string;
  author?: string;
  description?: string;
  sourceUrl?: string;
  methods: string[];
  userVariables: MusicSourcePluginVar[];
  lxSources?: Record<string, { name?: string; actions?: string[]; qualitys?: string[] }>;
};

type WorkerInitializedMessage = {
  type: 'initialized';
  meta: {
    platform?: string;
    name?: string;
    version?: string;
    author?: string;
    description?: string;
    sourceUrl?: string;
    methods: string[];
    userVariables: unknown[];
    lxSources?: Record<string, { name?: string; actions?: string[]; qualitys?: string[] }>;
  };
};

type WorkerScriptErrorMessage = { type: 'script-error'; message: string };
type WorkerInvokeResultMessage = { type: 'invoke-result'; callId: string; result: unknown };
type WorkerInvokeErrorMessage = { type: 'invoke-error'; callId: string; message: string };
type WorkerHttpRequestMessage = {
  type: 'http-request';
  requestId: string;
  url: string;
  options: Record<string, unknown>;
};
type WorkerLogMessage = { type: 'log'; level: 'log' | 'warn' | 'error' | 'info'; args: unknown[] };

type WorkerToRunnerMessage =
  | WorkerInitializedMessage
  | WorkerScriptErrorMessage
  | WorkerInvokeResultMessage
  | WorkerInvokeErrorMessage
  | WorkerHttpRequestMessage
  | WorkerLogMessage;

type PendingInvocation = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeoutId: number;
};

// ─── 歌曲条目适配（方言无关的统一入参形状） ───────────────────────────────

export const toPluginItem = (song: SongResult, platform: string) => {
  const artists = (song.ar || song.artists || [])
    .map((artist) => artist?.name)
    .filter(Boolean)
    .map((name) => ({ name }));
  const duration = song.dt || song.duration || 0;
  return {
    id: String(song.id),
    platform,
    name: song.name || '',
    artists,
    album:
      song.al?.name || song.album?.name ? { name: song.al?.name || song.album?.name } : undefined,
    duration,
    extra: (song as SongResult & { extra?: Record<string, unknown> }).extra
  };
};

export const toMusicFreeItem = (song: SongResult, platform: string): Record<string, unknown> => {
  const artists = (song.ar || song.artists || []).map((artist) => artist?.name).filter(Boolean);
  const durationMs = song.dt || song.duration || 0;
  const durationSeconds =
    song.dt || durationMs > 14400 ? Math.round(durationMs / 1000) : durationMs;
  const extra = (song as SongResult & { extra?: Record<string, unknown> }).extra || {};

  return {
    id: String(song.id),
    platform,
    title: song.name || '',
    artist: artists.join('、'),
    album: song.al?.name || song.album?.name || '',
    artwork: song.picUrl || song.al?.picUrl || song.album?.picUrl || '',
    duration: durationSeconds,
    // 网易/腾讯系插件会读 musicItem.qualities[quality]，缺了就是 TypeError 四档全抛
    qualities: { low: {}, standard: {}, high: {}, super: {} },
    ...extra
  };
};

/** MusicFree 协议的 MediaSource：userAgent 字段并入 headers（值不同时 headers 优先） */
export const adaptRawMediaSource = (value: unknown): PluginMediaSource | null => {
  if (typeof value === 'string') return validatePluginMediaSource({ url: value });
  if (!value || typeof value !== 'object') return null;

  const raw = value as Record<string, unknown>;
  const headers =
    raw.headers && typeof raw.headers === 'object'
      ? { ...(raw.headers as Record<string, string>) }
      : {};
  if (
    typeof raw.userAgent === 'string' &&
    raw.userAgent &&
    !Object.keys(headers).some((key) => key.toLowerCase() === 'user-agent')
  ) {
    headers['User-Agent'] = raw.userAgent;
  }

  return validatePluginMediaSource({
    ...raw,
    ...(Object.keys(headers).length > 0 ? { headers } : {})
  });
};

// ─── Runner ──────────────────────────────────────────────────────────────

export class PluginSandboxRunner {
  private readonly plugin: MusicSourcePlugin;
  private readonly initialMeta: MusicSourcePluginMeta;
  private worker: Worker | null = null;
  private initPromise: Promise<SandboxPluginRuntime> | null = null;
  private runtimeMeta: SandboxPluginRuntime | null = null;
  private pendingInvocations = new Map<string, PendingInvocation>();
  private pendingHttpCancels = new Map<string, () => void>();
  private callSequence = 0;
  private matchedItems = new Map<string, { item: Record<string, any>; expires: number }>();

  private initResolver: ((value: SandboxPluginRuntime) => void) | null = null;
  private initRejecter: ((error: Error) => void) | null = null;
  private initTimeoutId: number | null = null;

  constructor(plugin: MusicSourcePlugin) {
    this.plugin = plugin;
    this.initialMeta = parseMusicSourcePluginMeta(plugin.source);
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(new URL('./workers/pluginSandbox.worker.ts', import.meta.url), {
      type: 'module'
    });
    worker.onmessage = (event: MessageEvent<WorkerToRunnerMessage>) => {
      if (this.worker === worker) this.handleWorkerMessage(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      if (this.worker === worker) this.dispose(new Error(event.message || '音源插件运行异常'));
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.dispose(new Error('音源插件响应无法读取'));
    };
    this.worker = worker;
    return worker;
  }

  private postToWorker(message: RunnerToWorkerMessage): void {
    this.ensureWorker().postMessage(message);
  }

  private rejectInitialization(error: Error): void {
    if (!this.initPromise) return;
    this.initRejecter?.(error);
    this.clearInitializationState();
  }

  private clearInitializationState(): void {
    this.initResolver = null;
    this.initRejecter = null;
    if (this.initTimeoutId !== null) {
      clearTimeout(this.initTimeoutId);
      this.initTimeoutId = null;
    }
    this.initPromise = null;
  }

  private rejectAllInvocations(error: Error): void {
    for (const pending of this.pendingInvocations.values()) {
      clearTimeout(pending.timeoutId);
      pending.reject(error);
    }
    this.pendingInvocations.clear();
  }

  private toRuntimeMeta(meta: WorkerInitializedMessage['meta']): SandboxPluginRuntime {
    return {
      ...(meta.platform ? { platform: meta.platform } : {}),
      name: meta.name || this.initialMeta.name,
      ...(meta.version ? { version: meta.version } : {}),
      ...(meta.author ? { author: meta.author } : {}),
      ...(meta.description ? { description: meta.description } : {}),
      ...(meta.sourceUrl ? { sourceUrl: meta.sourceUrl } : {}),
      methods: meta.methods,
      userVariables: parseMusicFreeVars(meta.userVariables),
      ...(meta.lxSources ? { lxSources: meta.lxSources } : {})
    };
  }

  private handleWorkerMessage(message: WorkerToRunnerMessage): void {
    switch (message.type) {
      case 'initialized': {
        this.runtimeMeta = this.toRuntimeMeta(message.meta);
        this.initResolver?.(this.runtimeMeta);
        this.clearInitializationState();
        break;
      }
      case 'script-error':
        this.dispose(new Error(message.message));
        break;
      case 'invoke-result': {
        const pending = this.pendingInvocations.get(message.callId);
        if (!pending) return;
        clearTimeout(pending.timeoutId);
        this.pendingInvocations.delete(message.callId);
        pending.resolve(message.result);
        break;
      }
      case 'invoke-error': {
        const pending = this.pendingInvocations.get(message.callId);
        if (!pending) return;
        clearTimeout(pending.timeoutId);
        this.pendingInvocations.delete(message.callId);
        pending.reject(new Error(message.message));
        break;
      }
      case 'http-request':
        this.handleHttpRequest(message);
        break;
      case 'log':
        console[message.level](`[MusicSource:${this.plugin.name}]`, ...message.args);
        break;
      default:
        break;
    }
  }

  private handleHttpRequest(message: WorkerHttpRequestMessage): void {
    const worker = this.worker;
    if (!worker) return;
    const reply = (response: unknown, error?: string) => {
      if (this.worker !== worker) return;
      try {
        worker.postMessage({
          type: 'http-response',
          requestId: message.requestId,
          response,
          error
        });
      } catch {
        this.dispose(new Error('音源插件通信失败'));
      }
    };
    if (isAndroidApp && this.pendingHttpCancels.size >= 4) {
      this.dispose(new Error('音源插件同时发起了过多请求'));
      return;
    }
    const requestId =
      'plugin_sandbox_' +
      this.plugin.id +
      '_' +
      Date.now() +
      '_' +
      Math.random().toString(36).slice(2, 8);
    const controller = new AbortController();
    this.pendingHttpCancels.set(message.requestId, () => {
      controller.abort();
      if (!isAndroidApp) void cancelMusicSourceHttp(requestId).catch(() => {});
    });
    void requestMusicSourceHttp(
      message.url,
      {
        ...message.options,
        timeout: Math.max(1, Math.min(Number(message.options?.timeout) || 6000, 6000))
      },
      requestId,
      controller.signal
    ).then(
      (response) => {
        if (this.worker === worker && this.pendingHttpCancels.delete(message.requestId))
          reply(response);
      },
      (error: unknown) => {
        if (this.worker === worker && this.pendingHttpCancels.delete(message.requestId))
          reply(null, error instanceof Error ? error.message : String(error));
      }
    );
  }

  async initialize(): Promise<SandboxPluginRuntime> {
    if (this.runtimeMeta) return this.runtimeMeta;
    if (this.initPromise) return this.initPromise;

    const initializing = new Promise<SandboxPluginRuntime>((resolve, reject) => {
      this.initResolver = resolve;
      this.initRejecter = reject;
      this.initTimeoutId = window.setTimeout(() => {
        this.dispose(new Error('音源插件初始化超时'));
      }, 20000);
    });

    this.initPromise = initializing;
    try {
      this.postToWorker({
        type: 'initialize',
        script: this.plugin.source,
        dialect: this.plugin.dialect,
        scriptInfo: this.initialMeta
      });
    } catch {
      this.dispose(new Error('音源插件无法启动'));
    }
    return initializing;
  }

  private async invoke(
    method: string,
    args: unknown[],
    timeoutMs = 20000,
    signal?: AbortSignal
  ): Promise<unknown> {
    await this.initialize();
    checkSourceAbort(signal);
    const callId = `sandbox_call_${Date.now()}_${this.callSequence++}`;
    return new Promise<unknown>((resolve, reject) => {
      const abort = () => {
        this.pendingInvocations.delete(callId);
        if (!this.pendingInvocations.size) this.dispose(new Error('音源插件请求已取消'));
        window.clearTimeout(timeoutId);
        reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      };
      const timeoutId = window.setTimeout(() => {
        this.pendingInvocations.delete(callId);
        signal?.removeEventListener('abort', abort);
        const error = new Error('音源插件请求超时');
        if (!this.pendingInvocations.size) this.dispose(error);
        reject(error);
      }, timeoutMs);
      this.pendingInvocations.set(callId, {
        resolve: (value) => {
          signal?.removeEventListener('abort', abort);
          resolve(value);
        },
        reject: (error) => {
          signal?.removeEventListener('abort', abort);
          reject(error);
        },
        timeoutId
      });
      signal?.addEventListener('abort', abort, { once: true });
      try {
        this.postToWorker({
          type: 'invoke',
          callId,
          method,
          args,
          userVars: { ...this.plugin.userVars }
        });
      } catch (error) {
        window.clearTimeout(timeoutId);
        signal?.removeEventListener('abort', abort);
        this.pendingInvocations.delete(callId);
        reject(error);
      }
    });
  }

  async searchMusic(keyword: string, signal: AbortSignal): Promise<unknown[]> {
    if (this.plugin.dialect !== 'musicfree') return [];
    const runtime = await this.initialize();
    checkSourceAbort(signal);
    if (!runtime.methods.includes('search') || !runtime.methods.includes('getMediaSource'))
      return [];
    const result = (await this.invoke('search', [keyword, 1, 'music'], 5000, signal)) as {
      data?: unknown;
      songs?: unknown;
    } | null;
    const items = Array.isArray(result) ? result : result?.data || result?.songs;
    return Array.isArray(items) ? items.slice(0, 20) : [];
  }

  async getMusicFreeLyrics(
    item: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<string | undefined> {
    const runtime = await this.initialize();
    if (!runtime.methods.includes('getLyric')) return;
    const result = await this.invoke('getLyric', [cloneDeep(item)], 4000, signal);
    const lyric = typeof result === 'string' ? result : (result as { lyric?: unknown })?.lyric;
    return typeof lyric === 'string' ? lyric : undefined;
  }

  /**
   * 统一解析入口：SongResult + 音质 → 校验过的 MediaSource。
   * 方言差异（条目形状/ctx 注入/音质档位）已由 worker 适配层处理。
   */
  private activeResolutions = 0;

  async getMediaSource(...args: Parameters<PluginSandboxRunner['resolveMedia']>) {
    this.activeResolutions++;
    try {
      return await this.resolveMedia(...args);
    } finally {
      this.activeResolutions--;
    }
  }

  private async resolveMedia(
    song: SongResult,
    quality: string,
    deadline = Date.now() + 15000,
    verifyMedia?: (url: string, headers?: Record<string, string>) => Promise<string | null>,
    signal?: AbortSignal
  ): Promise<PluginMediaSource | null> {
    const runtime = await this.initialize();
    checkSourceAbort(signal);
    if (Date.now() >= deadline) return null;
    if (!runtime.methods.includes('getMediaSource')) return null;

    // 条目里的 platform 表示歌曲的来源平台（解析入参），与插件自身 platform 无关
    const songPlatform = song.source || 'netease';

    if (this.plugin.dialect === 'musicfree') {
      const ownSearchItem = song.source === `plugin:${this.plugin.id}` && song.musicFreeItem;
      let item = ownSearchItem || toMusicFreeItem(song, songPlatform);
      const foreignCatalog =
        musicCatalog(runtime.platform || this.plugin.platform) !== musicCatalog(songPlatform);
      if (!ownSearchItem && song.musicFreeItem && !runtime.methods.includes('search')) return null;
      if (
        !ownSearchItem &&
        runtime.methods.includes('search') &&
        (foreignCatalog || song.musicFreeItem)
      ) {
        const key = `${songPlatform}:${song.id}:${song.name}`;
        const cached = this.matchedItems.get(key);
        if (cached && cached.expires > Date.now()) item = cached.item;
        else {
          const artist = (song.ar || song.artists || [])
            .map((value) => value.name)
            .filter(Boolean)
            .join(' ');
          const result = (await this.invoke(
            'search',
            [[song.name, artist].filter(Boolean).join(' '), 1, 'music'],
            Math.max(1, Math.min(4000, deadline - Date.now())),
            signal
          )) as any;
          const items = Array.isArray(result) ? result : result?.data || result?.songs || [];
          let matched = matchMusicFreeItem(song, Array.isArray(items) ? items : []);
          if (!matched && artist && deadline - Date.now() > 1500) {
            const titleResults = (await this.invoke(
              'search',
              [catalogTitle(song.name), 1, 'music'],
              Math.max(1, Math.min(3000, deadline - Date.now())),
              signal
            )) as any;
            const candidates = Array.isArray(titleResults)
              ? titleResults
              : titleResults?.data || titleResults?.songs || [];
            matched = matchMusicFreeItem(song, Array.isArray(candidates) ? candidates : []);
          }
          if (!matched) return null;
          item = matched;
          this.matchedItems.set(key, { item: matched, expires: Date.now() + 5 * 60_000 });
          if (this.matchedItems.size > 128)
            this.matchedItems.delete(this.matchedItems.keys().next().value!);
        }
      }
      let lastError: unknown = null;
      for (const candidateQuality of getMusicFreeQualityLadder(quality)) {
        if (signal?.aborted || Date.now() >= deadline) break;
        try {
          const result = await this.invoke(
            'getMediaSource',
            [item, candidateQuality],
            Math.max(1, Math.min(4000, deadline - Date.now())),
            signal
          );
          const media = adaptRawMediaSource(result);
          if (media) {
            const url = verifyMedia ? await verifyMedia(media.url, media.headers) : media.url;
            if (url) return { ...media, url };
          }
        } catch (error) {
          lastError = error;
        }
      }
      if (!signal?.aborted && lastError)
        console.warn(`[MusicSource:${this.plugin.name}]`, lastError);
      return null;
    }

    if (this.plugin.dialect === 'lxmusic') {
      // 条目形状与 native 一致；worker 内的 LX 适配器负责转成 musicInfo 协议
      const item = toPluginItem(song, songPlatform);
      try {
        return adaptRawMediaSource(
          await this.invoke(
            'getMediaSource',
            [item, quality],
            Math.max(1, Math.min(4000, deadline - Date.now())),
            signal
          )
        );
      } catch (error) {
        console.warn(`[MusicSource:${this.plugin.name}] getMediaSource failed`, error);
        return null;
      }
    }

    const item = toPluginItem(song, songPlatform);
    const levels =
      quality === 'auto'
        ? ['jymaster', 'hires', 'lossless', 'exhigh', 'higher', 'standard']
        : [quality];
    for (const level of levels) {
      if (signal?.aborted || Date.now() >= deadline) break;
      try {
        const media = adaptRawMediaSource(
          await this.invoke(
            'getMediaSource',
            [item, level],
            Math.max(1, Math.min(4000, deadline - Date.now())),
            signal
          )
        );
        if (media) {
          const url = verifyMedia ? await verifyMedia(media.url, media.headers) : media.url;
          if (url) return { ...media, url };
        }
      } catch {
        /* The next supported quality may still be playable. */
      }
    }
    return null;
  }

  get idle() {
    return (
      !this.activeResolutions &&
      !this.initPromise &&
      !this.pendingInvocations.size &&
      !this.pendingHttpCancels.size
    );
  }

  getRuntimeMeta(): SandboxPluginRuntime | null {
    return this.runtimeMeta;
  }

  dispose(error = new Error('音源插件已销毁')): void {
    for (const cancel of this.pendingHttpCancels.values()) {
      try {
        cancel();
      } catch {
        // Ignore cancellation errors while disposing a source.
      }
    }
    this.pendingHttpCancels.clear();
    this.matchedItems.clear();
    this.rejectInitialization(error);
    this.rejectAllInvocations(error);
    this.clearInitializationState();
    this.worker?.terminate();
    this.worker = null;
    this.runtimeMeta = null;
  }
}

// ─── 实例缓存（源码/变量变化自动重建） ────────────────────────────────────

const runnerCache = new Map<string, { fingerprint: string; runner: PluginSandboxRunner }>();

export const getPluginSandboxRunner = async (
  plugin: MusicSourcePlugin
): Promise<PluginSandboxRunner> => {
  // Keep a small warm pool without limiting the number of installed providers.
  for (const [key, entry] of runnerCache) {
    if (runnerCache.size < (isAndroidApp ? 4 : 8)) break;
    if (key !== plugin.id && entry.runner.idle) disposePluginSandbox(key);
  }
  const fingerprint = `${plugin.updatedAt}:${plugin.id}:${plugin.dialect}`;
  const cached = runnerCache.get(plugin.id);
  if (cached?.fingerprint === fingerprint) {
    runnerCache.delete(plugin.id);
    runnerCache.set(plugin.id, cached);
    await cached.runner.initialize();
    return cached.runner;
  }

  if (cached) disposePluginSandbox(plugin.id);
  if (!plugin.source) {
    plugin = { ...plugin, source: await readPluginScript(plugin.id) };
    const concurrent = runnerCache.get(plugin.id);
    if (concurrent) {
      if (concurrent.fingerprint !== fingerprint) throw new Error('音源配置已更改');
      await concurrent.runner.initialize();
      return concurrent.runner;
    }
  }
  const runner = new PluginSandboxRunner(plugin);
  runnerCache.set(plugin.id, { fingerprint, runner });
  try {
    await runner.initialize();
    return runner;
  } catch (error) {
    if (runnerCache.get(plugin.id)?.runner === runner) runnerCache.delete(plugin.id);
    runner.dispose();
    throw error;
  }
};

export const disposePluginSandbox = (pluginId: string): void => {
  const cached = runnerCache.get(pluginId);
  cached?.runner.dispose();
  runnerCache.delete(pluginId);
};

export const disposeAllPluginSandboxes = (): void => {
  for (const cached of runnerCache.values()) cached.runner.dispose();
  runnerCache.clear();
};

export { inferPluginAudioFormat };
