/**
 * 播放控制器
 *
 * 核心播放流程管理，使用 generation-based 取消模式替代原 playerCore.ts 中的控制流。
 * 每次 playTrack() 调用递增 generation，所有异步操作在 await 后检查 generation 是否过期。
 *
 * 导出：playTrack, reparseCurrentSong, initializePlayState, setupUrlExpiredHandler, getCurrentGeneration
 */

import { cloneDeep } from 'lodash';
import { createDiscreteApi } from 'naive-ui';

import i18n from '@/../i18n/renderer';
import { getParsingMusicUrl } from '@/api/music';
import { loadLrc, loadTrackLyrics, parseFileLyrics, useSongDetail } from '@/hooks/usePlayerHooks';
import { audioService } from '@/services/audioService';
import { beginPlaybackReport, updatePlaybackReport } from '@/services/playbackDiagnostics';
import { playbackRequestManager } from '@/services/playbackRequestManager';
import { preloadService } from '@/services/preloadService';
import { setSongQuality, type SongQuality } from '@/services/songQuality';
import { SongSourceConfigManager } from '@/services/SongSourceConfigManager';
import { markUnplayableMedia } from '@/services/unplayableMedia';
import type { Platform, SongResult } from '@/types/music';
import { getImgUrl, isAndroidApp } from '@/utils';
import { getImageLinearBackground } from '@/utils/linearColor';
import { readPlaybackProgress } from '@/utils/playerUtils';
import { sameSong } from '@/utils/songIdentity';

import { playbackIssue } from './playbackIssue';

const { message } = createDiscreteApi(['message']);
const SONG_DETAIL_TIMEOUT_MS = 15_000;

let reparseGeneration = 0;

/**
 * 获取当前 generation（用于外部检查）
 */
export const getCurrentGeneration = (): number => playbackRequestManager.getGeneration();

// ==================== 懒加载 Store（避免循环依赖） ====================

const getPlayerCoreStore = async () => {
  const { usePlayerCoreStore } = await import('@/store/modules/playerCore');
  return usePlayerCoreStore();
};

const getPlaylistStore = async () => {
  const { usePlaylistStore } = await import('@/store/modules/playlist');
  return usePlaylistStore();
};

const getPlayHistoryStore = async () => {
  const { usePlayHistoryStore } = await import('@/store/modules/playHistory');
  return usePlayHistoryStore();
};

const getSettingsStore = async () => {
  const { useSettingsStore } = await import('@/store/modules/settings');
  return useSettingsStore();
};

// ==================== 内部辅助函数 ====================

/**
 * 加载元数据（歌词 + 背景色），并行执行
 */
const loadMetadata = async (
  music: SongResult
): Promise<{
  lyrics: SongResult['lyric'];
  cover?: string;
  backgroundColor: string;
  primaryColor: string;
}> => {
  if (music.source === 'local') {
    if (String(music.id).startsWith('android-download:')) {
      const { prepareDownloadMetadata } = await import('@/services/downloadMetadata');
      const metadata = await prepareDownloadMetadata(
        String(music.id).slice('android-download:'.length)
      );
      const cover = metadata.cover || music.picUrl;
      return {
        lyrics: metadata.lyric || music.lyric,
        cover,
        ...(await getImageLinearBackground(getImgUrl(cover, '30y30')))
      };
    }
    if (String(music.id).startsWith('android-local:')) {
      const { getAndroidLocalMetadata } = await import('@/services/androidLocalMusic');
      const { fetchLocalLyrics } = await import('@/services/localLyrics');
      const metadata = await getAndroidLocalMetadata(String(music.id));
      let lyrics = parseFileLyrics(metadata.lyrics) || music.lyric;
      if (!lyrics?.lrcTimeArray?.length) {
        const artist =
          music.ar
            ?.map((item) => item.name)
            .filter(Boolean)
            .join(' / ') ||
          music.song?.artists
            ?.map((item) => item.name)
            .filter(Boolean)
            .join(' / ') ||
          '';
        lyrics = (await fetchLocalLyrics(music.name, artist, loadLrc)) || lyrics;
      }
      return {
        lyrics,
        backgroundColor: '#29292d',
        primaryColor: '#ffffff'
      };
    }
    return { lyrics: music.lyric, backgroundColor: '#29292d', primaryColor: '#ffffff' };
  }
  const [lyrics, { backgroundColor, primaryColor }] = await Promise.all([
    (async () => {
      if (music.lyric?.lrcTimeArray?.length) {
        return music.lyric;
      }
      return await loadTrackLyrics(music);
    })(),
    (async () => {
      if (music.backgroundColor && music.primaryColor) {
        return { backgroundColor: music.backgroundColor, primaryColor: music.primaryColor };
      }
      return await getImageLinearBackground(getImgUrl(music?.picUrl, '30y30'));
    })()
  ]);

  return { lyrics, backgroundColor, primaryColor };
};

/**
 * 加载并播放音频
 */
const loadAndPlayAudio = async (
  song: SongResult,
  shouldPlay: boolean,
  startTime: number,
  deadline?: number,
  signal?: AbortSignal,
  onFirstData?: (preloaded: boolean) => void
): Promise<void> => {
  if (!song.playMusicUrl) {
    throw new Error('歌曲没有播放URL');
  }

  // 优先切换到下一首已预热的媒体元素，未预热时继续沿用常规加载路径。
  console.log(`[playbackController] 开始播放: ${song.name}`);
  const generation = getCurrentGeneration();
  const preloadedSound = preloadService.consumeSound(song, song.playMusicUrl);
  if (generation !== getCurrentGeneration()) {
    if (preloadedSound) {
      preloadedSound.pause();
      preloadedSound.removeAttribute('src');
      preloadedSound.load();
    }
    throw new DOMException('Playback cancelled', 'AbortError');
  }
  await audioService.play(song.playMusicUrl, song, shouldPlay, startTime, preloadedSound, {
    deadline,
    signal,
    onFirstData: () => onFirstData?.(!!preloadedSound)
  });
};

/**
 * 触发预加载下一首/下下首歌曲（立即触发）
 */
const triggerPreload = async (song: SongResult, gen: number): Promise<void> => {
  try {
    const playlistStore = await getPlaylistStore();
    if (gen !== getCurrentGeneration()) return;
    const list = playlistStore.playList;
    if (Array.isArray(list) && list.length > 0) {
      const idx = list.findIndex((item: SongResult) => sameSong(item, song));
      if (idx !== -1) {
        // Queue edits can move the active item while its URL is resolving.
        // Reconcile on commit so the following next/previous uses the live order.
        playlistStore.playListIndex = idx;
        // 立即触发预加载，不等待
        playlistStore.preloadNextSongs(idx);
      }
    }
  } catch (e) {
    console.warn('预加载触发失败（可能是依赖未加载或循环依赖），已忽略:', e);
  }
};

/**
 * 更新文档标题
 */
const updateDocumentTitle = (music: SongResult): void => {
  let title = music.name;
  if (music.source === 'netease' && music?.song?.artists) {
    title += ` - ${music.song.artists.reduce(
      (prev: string, curr: any) => `${prev}${curr.name}/`,
      ''
    )}`;
  }
  document.title = 'HaruMusic - ' + title;
};

// ==================== 导出函数 ====================

/**
 * 核心播放函数（优化版）
 *
 * @param music 要播放的歌曲
 * @param shouldPlay 是否立即播放（默认 true）
 * @returns 是否成功
 */
type PlaybackOptions = {
  startTime?: number;
  recovery?: boolean;
  // A retry uses the previous preference and cannot confirm a quality change.
  qualityTrial?: boolean;
  recordHistory?: boolean;
};

export const playTrack = async (
  music: SongResult,
  shouldPlay: boolean = true,
  options: PlaybackOptions = {}
): Promise<boolean> => {
  if (!music?.id) return false;
  playbackIssue.value = null;
  const playbackStartedAt = Date.now();
  const playbackDeadline = playbackStartedAt + (music.source === 'local' ? 30000 : 15000);
  const requestId = playbackRequestManager.createRequest(music, shouldPlay);
  const gen = getCurrentGeneration();
  beginPlaybackReport(requestId, music.name);
  const playerCore = await getPlayerCoreStore();
  if (gen !== getCurrentGeneration()) return false;
  const audioTrackBeforeSwitch = audioService.getCurrentTrack();
  const wasPlayingBeforeSwitch = playerCore.play;
  const previousPlayIntent = playerCore.userPlayIntent;
  const previousMusic =
    audioTrackBeforeSwitch && !sameSong(audioTrackBeforeSwitch, playerCore.playMusic)
      ? audioTrackBeforeSwitch
      : playerCore.playMusic;
  const previousMusicUrl =
    previousMusic === playerCore.playMusic
      ? playerCore.playMusicUrl
      : previousMusic.playMusicUrl || '';
  const signal = playbackRequestManager.getSignal();
  let committed = false;
  if (music.id !== playerCore.playMusic.id) {
    SongSourceConfigManager.clearTriedSources(music.id);
  }
  if (music.id !== playerCore.playMusic.id || music.source !== playerCore.playMusic.source) {
    preloadService.retain(music);
  }
  if (!options.recovery) resetUrlExpiredRetry();

  const originalMusic = { ...music };
  let loadedMetadata: Awaited<ReturnType<typeof loadMetadata>> | null = null;
  const applyLoadedMetadata = () => {
    if (
      !committed ||
      !loadedMetadata ||
      gen !== getCurrentGeneration() ||
      playerCore.playMusic.id !== originalMusic.id ||
      playerCore.playMusic.source !== originalMusic.source
    )
      return;
    if (loadedMetadata.lyrics) playerCore.playMusic.lyric = loadedMetadata.lyrics;
    if (loadedMetadata.cover) {
      playerCore.playMusic.picUrl = loadedMetadata.cover;
      playerCore.playMusic.al = { ...playerCore.playMusic.al, picUrl: loadedMetadata.cover };
    }
    playerCore.playMusic.backgroundColor = loadedMetadata.backgroundColor;
    playerCore.playMusic.primaryColor = loadedMetadata.primaryColor;
    // 触发 watcher 更新
    playerCore.playMusic = { ...playerCore.playMusic };
  };
  const refreshMetadata = () =>
    loadMetadata(originalMusic)
      .then((result) => {
        loadedMetadata = result;
        applyLoadedMetadata();
      })
      .catch((error) => {
        // 元数据加载失败不阻塞播放
        console.warn('[playbackController] 元数据加载失败:', error);
      });
  const isAndroidDownload =
    originalMusic.source === 'local' && String(originalMusic.id).startsWith('android-download:');
  if (!isAndroidDownload) void refreshMetadata();

  const { getSongDetail } = useSongDetail();
  const startTime =
    Number.isFinite(options.startTime) && options.startTime! >= 0 ? options.startTime! : 0;
  let candidate = originalMusic;
  let resolveMs = 0,
    bufferMs = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const attemptStartedAt = Date.now();
    let audioUrl: string | undefined;
    let audioStartedAt = 0;
    let firstDataAt: number | undefined;
    updatePlaybackReport(requestId, {
      status: 'preparing',
      attempts: attempt + 1,
      firstDataMs: undefined,
      startAfterDataMs: undefined,
      preloaded: undefined
    });
    try {
      let detailTimeout: ReturnType<typeof setTimeout> | undefined;
      let song: SongResult;
      try {
        song = await Promise.race([
          getSongDetail(candidate, requestId),
          new Promise<never>((_, reject) => {
            detailTimeout = setTimeout(
              () => reject(new Error('获取歌曲信息超时，请检查网络或本地文件访问权限。')),
              Math.max(1, Math.min(SONG_DETAIL_TIMEOUT_MS, playbackDeadline - Date.now() - 1500))
            );
          })
        ]);
      } finally {
        if (detailTimeout) clearTimeout(detailTimeout);
      }
      if (gen !== getCurrentGeneration()) return false;
      if (!song.playMusicUrl) throw new Error('歌曲没有播放URL');
      resolveMs += Date.now() - attemptStartedAt;
      updatePlaybackReport(requestId, { status: 'buffering', resolveMs, attempts: attempt + 1 });
      audioUrl = song.playMusicUrl;
      playbackRequestManager.markBuffering(requestId);
      audioService.setVolume(playerCore.isMuted ? 0 : playerCore.volume);
      audioService.setPlaybackRate(playerCore.playbackRate);
      audioStartedAt = Date.now();
      await loadAndPlayAudio(song, shouldPlay, startTime, playbackDeadline, signal, (preloaded) => {
        firstDataAt = Date.now();
        updatePlaybackReport(requestId, {
          firstDataMs: firstDataAt - playbackStartedAt,
          preloaded
        });
      });
      if (gen !== getCurrentGeneration()) return false;
      const audioReadyAt = Date.now();
      playerCore.userPlayIntent = shouldPlay;
      playerCore.playMusic = { ...song, playLoading: false, isFirstPlay: false };
      playerCore.playMusicUrl = audioUrl;
      updateDocumentTitle(song);
      committed = true;
      applyLoadedMetadata();
      if (isAndroidDownload) void refreshMetadata();
      bufferMs += audioReadyAt - audioStartedAt;
      updatePlaybackReport(requestId, {
        status: shouldPlay ? 'playing' : 'ready',
        resolveMs,
        bufferMs,
        startAfterDataMs:
          shouldPlay && firstDataAt !== undefined ? audioReadyAt - firstDataAt : undefined
      });
      console.info('[playback-timing]', {
        songId: music.id,
        source: music.source,
        attempt,
        prepareMs: audioStartedAt - attemptStartedAt,
        audioReadyMs: Date.now() - audioStartedAt,
        totalMs: Date.now() - playbackStartedAt
      });

      playerCore.setIsPlay(shouldPlay);
      playbackRequestManager.completeRequest(requestId);
      window.dispatchEvent(
        new CustomEvent('audio-ready', {
          detail: { sound: audioService.getCurrentSound(), shouldPlay }
        })
      );
      void triggerPreload(playerCore.playMusic, gen);
      if (shouldPlay && options.recordHistory !== false) {
        try {
          const history = await getPlayHistoryStore();
          if (gen !== getCurrentGeneration()) return false;
          if (music.isPodcast) {
            if (music.program) history.addPodcast(music.program);
          } else {
            history.addMusic(playerCore.playMusic);
          }
        } catch (error) {
          console.warn('[playbackController] 添加播放历史失败:', error);
        }
      }
      return true;
    } catch (error) {
      if (gen !== getCurrentGeneration()) return false;
      const name = (error as Error)?.name;
      if (audioStartedAt) bufferMs += Date.now() - audioStartedAt;
      else resolveMs += Date.now() - attemptStartedAt;
      updatePlaybackReport(requestId, {
        status: 'failed',
        error: name || 'Error',
        attempts: attempt + 1,
        resolveMs,
        bufferMs
      });
      if (
        audioUrl &&
        music.source !== 'local' &&
        (name === 'AudioLoadTimeout' ||
          [2, 3, 4].includes((error as Error & { mediaCode?: number }).mediaCode || 0))
      )
        markUnplayableMedia(audioUrl);
      if (
        attempt === 0 &&
        !options.recovery &&
        !options.qualityTrial &&
        music.source !== 'local' &&
        audioUrl &&
        /^(https?:\/\/|pluginmedia:)/i.test(audioUrl) &&
        name !== 'AbortError' &&
        name !== 'NotAllowedError' &&
        playbackDeadline - Date.now() > 1500
      ) {
        await clearParsedUrlCache(music.id);
        if (gen !== getCurrentGeneration()) return false;
        candidate = { ...originalMusic, playMusicUrl: undefined, expiredAt: undefined };
        continue;
      }

      console.error('[playbackController] 播放失败:', error);
      const previousAudioIsIntact =
        !!audioTrackBeforeSwitch && audioService.getCurrentTrack() === audioTrackBeforeSwitch;
      if (previousAudioIsIntact) {
        playerCore.playMusic = previousMusic;
        playerCore.playMusicUrl = previousMusicUrl;
        if (previousMusic.id) updateDocumentTitle(previousMusic);
        const ended = audioService.getCurrentSound()?.ended === true;
        playerCore.userPlayIntent = previousPlayIntent && !ended;
        playerCore.setIsPlay(wasPlayingBeforeSwitch && !ended);
      } else {
        playerCore.setIsPlay(false);
        playerCore.userPlayIntent = false;
        playerCore.playMusic.playLoading = false;
        audioService.pause();
      }
      playerCore.playMusic.playLoading = false;
      if (name === 'MusicSourceError' && isAndroidApp && shouldPlay) {
        playbackIssue.value = { song: originalMusic, reason: (error as Error).message, startTime };
      } else if (!options.qualityTrial && name !== 'AbortError') {
        message.error(
          name === 'MusicSourceError'
            ? (error as Error).message
            : i18n.global.t(
                name === 'NotAllowedError' ? 'player.resumeFailed' : 'player.playFailed'
              )
        );
      }
      playbackRequestManager.failRequest(requestId);
      return false;
    }
  }
  return false;
};

export const resumeCurrentSong = async (): Promise<boolean> => {
  const initialGeneration = getCurrentGeneration();
  const core = await getPlayerCoreStore();
  if (initialGeneration !== getCurrentGeneration() || !core.playMusic?.id) return false;
  const song = { ...core.playMusic };
  const sound = audioService.getCurrentSound();
  if (
    !sound ||
    sound.error ||
    sound.readyState < 2 ||
    !sameSong(audioService.getCurrentTrack(), song)
  ) {
    return playTrack(song, true, {
      startTime: readPlaybackProgress(song),
      recordHistory: false
    });
  }

  const requestId = playbackRequestManager.createRequest(song);
  playbackRequestManager.markBuffering(requestId);
  const gen = getCurrentGeneration();
  core.userPlayIntent = true;
  core.playMusic.playLoading = true;
  try {
    audioService.setVolume(core.isMuted ? 0 : core.volume);
    audioService.setPlaybackRate(core.playbackRate);
    await loadAndPlayAudio(
      song,
      true,
      sound.ended ? 0 : sound.currentTime,
      undefined,
      playbackRequestManager.getSignal()
    );
    if (gen !== getCurrentGeneration()) return false;
    core.setIsPlay(true);
    core.playMusic.playLoading = false;
    playbackRequestManager.completeRequest(requestId);
    window.dispatchEvent(new CustomEvent('audio-ready', { detail: { sound, shouldPlay: true } }));
    return true;
  } catch (error) {
    if (gen !== getCurrentGeneration()) return false;
    if (
      song.source !== 'local' &&
      /^(https?:|pluginmedia:)/i.test(song.playMusicUrl || '') &&
      !['AbortError', 'NotAllowedError'].includes((error as Error).name)
    ) {
      playbackRequestManager.failRequest(requestId);
      await clearParsedUrlCache(song.id);
      if (gen !== getCurrentGeneration()) return false;
      return playTrack({ ...song, playMusicUrl: undefined, expiredAt: undefined }, true, {
        startTime: sound.ended ? 0 : sound.currentTime,
        recordHistory: false,
        recovery: true
      });
    }
    core.setIsPlay(false);
    core.userPlayIntent = false;
    core.playMusic.playLoading = false;
    playbackRequestManager.failRequest(requestId);
    console.error('[playbackController] 恢复播放失败:', error);
    message.error(i18n.global.t('player.resumeFailed'));
    return false;
  }
};

/**
 * 使用指定音源重新解析当前歌曲
 *
 * @param sourcePlatform 目标音源平台
 * @param isAuto 是否为自动切换
 * @returns 是否成功
 */
export const reparseCurrentSong = async (
  sourcePlatform: Platform,
  isAuto: boolean = false
): Promise<boolean> => {
  const gen = getCurrentGeneration();
  const reparseGen = ++reparseGeneration;
  try {
    const playerCore = await getPlayerCoreStore();
    if (gen !== getCurrentGeneration() || reparseGen !== reparseGeneration) return false;
    const currentSong = playerCore.playMusic;

    if (!currentSong || !currentSong.id) {
      console.warn('[playbackController] 没有有效的播放对象');
      return false;
    }

    // 本地库使用路径哈希作为 ID，不能用 parseInt 将其截断为另一首在线歌曲。
    const numericId = Number(currentSong.id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) return false;

    console.log(`[playbackController] 使用音源 ${sourcePlatform} 重新解析歌曲 ${numericId}`);

    const songData = cloneDeep(currentSong);
    const res = await getParsingMusicUrl(numericId, songData, sourcePlatform);
    if (gen !== getCurrentGeneration() || reparseGen !== reparseGeneration) return false;

    if (res && res.data && res.data.data && res.data.data.url) {
      const newUrl = res.data.data.url;
      console.log(`[playbackController] 解析成功，获取新URL: ${newUrl.substring(0, 50)}...`);

      const updatedMusic: SongResult = {
        ...currentSong,
        playMusicUrl: newUrl,
        expiredAt: Date.now() + 1800000
      };
      // Resolution can take seconds. Read live progress and intent only when
      // committing the replacement, leaving the old stream audible meanwhile.
      const currentSound = audioService.getCurrentSound();
      const startTime = currentSound?.currentTime ?? 0;
      const shouldPlay = currentSound ? !currentSound.paused : playerCore.isPlaying;
      const playback = playTrack(updatedMusic, shouldPlay, { startTime, recordHistory: false });
      const playbackGeneration = getCurrentGeneration();
      const success = await playback;
      if (!success || playbackGeneration !== getCurrentGeneration()) return false;

      // 更新播放列表中的歌曲信息
      const playlistStore = await getPlaylistStore();
      if (playbackGeneration !== getCurrentGeneration()) return false;
      SongSourceConfigManager.setConfig(
        currentSong.id,
        [sourcePlatform],
        isAuto ? 'auto' : 'manual'
      );
      playlistStore.updateSong(updatedMusic);

      return true;
    } else {
      console.warn(`[playbackController] 使用音源 ${sourcePlatform} 解析失败`);
      return false;
    }
  } catch (error) {
    console.error('[playbackController] 重新解析失败:', error);
    return false;
  }
};

/** Change only the current song's quality. Resolve before interrupting playback. */
export const switchCurrentSongQuality = async (quality: SongQuality | null): Promise<boolean> => {
  const generation = getCurrentGeneration();
  const request = ++reparseGeneration;
  const core = await getPlayerCoreStore();
  const song = core.playMusic;
  if (!song?.id || !Number.isSafeInteger(Number(song.id)) || Number(song.id) <= 0 || song.isPodcast)
    return false;
  const { resolveSong } = await import('@/services/musicSource/resolver');
  const result = await resolveSong(cloneDeep(song), {
    quality: quality ?? 'auto',
    force: true
  });
  if (
    !result ||
    generation !== getCurrentGeneration() ||
    request !== reparseGeneration ||
    !sameSong(core.playMusic, song)
  )
    return false;
  const sound = audioService.getCurrentSound();
  const position = sound?.currentTime ?? 0;
  const shouldPlay = sound ? !sound.paused : core.isPlaying;
  const previous = { ...core.playMusic };
  const next = { ...previous, playMusicUrl: result.media.url, expiredAt: Date.now() + 1800000 };
  const pending = playTrack(next, shouldPlay, {
    startTime: position,
    recordHistory: false,
    qualityTrial: true
  });
  const activeGeneration = getCurrentGeneration();
  const success = await pending;
  if (activeGeneration !== getCurrentGeneration() || request !== reparseGeneration) return false;
  if (!success) {
    void clearParsedUrlCache(song.id);
    // A staged failure can leave the original media playing without a reload.
    if (
      previous.playMusicUrl &&
      !(
        sameSong(audioService.getCurrentTrack(), previous) &&
        sound &&
        sound.readyState >= 2 &&
        !sound.error &&
        sound === audioService.getCurrentSound()
      )
    )
      await playTrack(previous, shouldPlay, { startTime: position, recordHistory: false });
    return false;
  }
  setSongQuality(song.id, quality);
  const playlist = await getPlaylistStore();
  if (activeGeneration === getCurrentGeneration()) playlist.updateSong(next);
  return true;
};

/**
 * URL 过期恢复：同一首歌仅静默重试一次。
 * 重试仍失败说明重新解析也救不回来（音源无资源/文件损坏），继续原地重试
 * 只会死循环，应当直接切到下一首
 */
const MAX_URL_EXPIRED_RETRIES = 1;
let urlExpiredRetrySongId: string | number | null = null;
let urlExpiredRetryCount = 0;

/** 只有新的主动播放才重置，恢复出声后立即再次失败不能无限重试。 */
const resetUrlExpiredRetry = (): void => {
  urlExpiredRetrySongId = null;
  urlExpiredRetryCount = 0;
};

/**
 * 清除歌曲的解析 URL 缓存。
 * 播放失败大概率是缓存的解析 URL 已失效或内容损坏（如返回 HTML 触发
 * Format error），不清缓存的话重新解析会再次命中同一个坏 URL 形成死循环
 */
const clearParsedUrlCache = async (songId: string | number): Promise<void> => {
  // 本地歌曲 id 为 hex 字符串，无解析缓存可清
  const numeric = /^\d+$/.test(String(songId));
  if (!numeric && !String(songId).startsWith('plugin:')) return;
  try {
    const { MusicResolveCache } = await import('@/services/musicSource/cache');
    await MusicResolveCache.clearMusicCache(numeric ? Number(songId) : songId);
  } catch (error) {
    console.warn('[playbackController] 清除URL缓存失败:', error);
  }
};

/**
 * 设置 URL 过期事件处理器
 * 监听 audioService 的 url_expired 事件，自动重新获取 URL 并恢复播放。
 * 恢复策略：清坏缓存 → 有限次重试 → 仍失败则自动切下一首
 */
let playbackHandlersInitialized = false;
let recoveryInFlight: number | null = null;

const handleUrlExpired = async (expiredTrack: SongResult): Promise<void> => {
  if (
    !expiredTrack ||
    expiredTrack.playMusicUrl?.startsWith('local://') ||
    playbackRequestManager.getCurrentRequestId()
  )
    return;
  const gen = getCurrentGeneration();
  if (recoveryInFlight === gen) return;
  recoveryInFlight = gen;
  try {
    const core = await getPlayerCoreStore();
    if (
      gen !== getCurrentGeneration() ||
      !core.userPlayIntent ||
      !sameSong(core.playMusic, expiredTrack) ||
      core.playMusic.playMusicUrl !== expiredTrack.playMusicUrl
    )
      return;

    if (urlExpiredRetrySongId !== expiredTrack.id) {
      urlExpiredRetrySongId = expiredTrack.id;
      urlExpiredRetryCount = 0;
    }
    let activeGeneration = gen;
    if (urlExpiredRetryCount < MAX_URL_EXPIRED_RETRIES) {
      urlExpiredRetryCount++;
      const startTime = audioService.getCurrentSound()?.currentTime ?? 0;
      await clearParsedUrlCache(expiredTrack.id);
      if (gen !== getCurrentGeneration()) return;
      const playback = playTrack(
        { ...expiredTrack, playMusicUrl: undefined, expiredAt: undefined },
        true,
        { startTime, recovery: true, recordHistory: false }
      );
      activeGeneration = getCurrentGeneration();
      if (await playback) return;
    }
    if (activeGeneration !== getCurrentGeneration()) return;
    const playlist = await getPlaylistStore();
    if (activeGeneration !== getCurrentGeneration()) return;
    core.setIsPlay(false);
    if (playlist.playList.length > 1 || core.isFmPlaying) {
      await playlist.nextPlay(false, true);
    } else {
      core.handlePause();
    }
  } catch (error) {
    console.error('[playbackController] 处理URL过期事件失败:', error);
  } finally {
    if (recoveryInFlight === gen) recoveryInFlight = null;
  }
};

export const setupUrlExpiredHandler = (): void => {
  if (playbackHandlersInitialized) return;
  playbackHandlersInitialized = true;
  audioService.on('url_expired', handleUrlExpired);
  audioService.on('playback_error', async (track: SongResult) => {
    if (playbackRequestManager.getCurrentRequestId()) return;
    const gen = getCurrentGeneration();
    const core = await getPlayerCoreStore();
    if (gen !== getCurrentGeneration() || !sameSong(core.playMusic, track)) return;
    core.handlePause();
    message.error(i18n.global.t('player.playFailed'));
  });
  audioService.on('play_request', resumeCurrentSong);
  const pauseCurrent = async () => {
    const gen = getCurrentGeneration();
    const core = await getPlayerCoreStore();
    if (gen === getCurrentGeneration()) core.handlePause();
  };
  audioService.on('pause_request', pauseCurrent);
  audioService.on('stop_request', pauseCurrent);
};

/**
 * 初始化播放状态
 * 应用启动时恢复上次的播放状态
 */
export const initializePlayState = async (): Promise<void> => {
  const gen = getCurrentGeneration();
  const playerCore = await getPlayerCoreStore();
  const settingsStore = await getSettingsStore();
  if (gen !== 0 || gen !== getCurrentGeneration()) return;
  audioService.setPlaybackRate(playerCore.playbackRate);
  audioService.setVolume(playerCore.isMuted ? 0 : playerCore.volume);

  if (!playerCore.playMusic?.id) {
    console.log('[playbackController] 没有保存的播放状态，跳过初始化');
    return;
  }

  const savedSong = { ...playerCore.playMusic };
  try {
    console.log('[playbackController] 恢复上次播放的音乐:', playerCore.playMusic.name);
    const isPlaying = settingsStore.setData.autoPlay;

    if (!isPlaying) {
      // 自动播放禁用：仅加载元数据，不播放
      console.log('[playbackController] 自动播放已禁用，仅加载元数据');

      try {
        const { lyrics, cover, backgroundColor, primaryColor } = await loadMetadata(savedSong);
        if (gen !== getCurrentGeneration()) return;
        playerCore.playMusic.lyric = lyrics;
        if (cover) {
          playerCore.playMusic.picUrl = cover;
          playerCore.playMusic.al = { ...playerCore.playMusic.al, picUrl: cover };
        }
        playerCore.playMusic.backgroundColor = backgroundColor;
        playerCore.playMusic.primaryColor = primaryColor;
      } catch (e) {
        console.warn('[playbackController] 加载元数据失败:', e);
      }
      if (gen !== getCurrentGeneration()) return;

      playerCore.play = false;
      playerCore.isPlay = false;
      playerCore.userPlayIntent = false;

      updateDocumentTitle(playerCore.playMusic);

      // 恢复上次保存的播放进度（仅UI显示）
      try {
        const savedProgress = readPlaybackProgress(savedSong);
        if (savedProgress > 0) {
          const { nowTime, allTime } = await import('@/hooks/MusicHook');
          if (gen !== getCurrentGeneration()) return;
          nowTime.value = savedProgress;
          // 用歌曲时长设置 allTime（dt 单位是毫秒）
          if (playerCore.playMusic.dt) {
            allTime.value = playerCore.playMusic.dt / 1000;
          }
        }
      } catch (e) {
        console.warn('[playbackController] 恢复播放进度失败:', e);
      }
    } else {
      // 自动播放启用：调用 playTrack 恢复播放
      // 本地音乐（local:// 协议）不需要重新获取 URL，保留原始路径
      const isLocalMusic = playerCore.playMusic.playMusicUrl?.startsWith('local://');

      await playTrack(
        {
          ...playerCore.playMusic,
          isFirstPlay: true,
          playMusicUrl: isLocalMusic ? playerCore.playMusic.playMusicUrl : undefined
        },
        true,
        { startTime: readPlaybackProgress(savedSong), recordHistory: false }
      );
    }
  } catch (error) {
    if (gen !== getCurrentGeneration()) return;
    console.error('[playbackController] 恢复播放状态失败:', error);
    playerCore.play = false;
    playerCore.isPlay = false;
    playerCore.playMusic = {} as SongResult;
    playerCore.playMusicUrl = '';
  }
};
