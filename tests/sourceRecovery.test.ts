import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MusicSourceProvider } from '@/services/musicSource/types';
import { SourceAccessRejected } from '@/services/musicSource/types';
import type { SongResult } from '@/types/music';

const mocks = vi.hoisted(() => ({
  providers: [] as MusicSourceProvider[],
  save: vi.fn(),
  get: vi.fn(),
  drop: vi.fn(),
  pin: vi.fn()
}));
vi.mock('@/hooks/MusicHook', () => ({
  musicDB: { getData: mocks.get, saveData: mocks.save, deleteData: mocks.drop }
}));
vi.mock('@/utils', () => ({ isAndroidApp: false, isElectron: true }));
vi.mock('@/store', () => ({ useSettingsStore: () => ({ setData: {} }) }));
vi.mock('@/services/SongSourceConfigManager', () => ({
  SongSourceConfigManager: { getConfig: mocks.pin }
}));
vi.mock('@/services/musicSource/registry', () => ({
  useMusicSourceRegistry: () => ({
    orderedProviders: (keys?: string[]) =>
      mocks.providers.filter((p) => !keys || keys.includes(p.key))
  })
}));

import {
  getMusicResolveFailure,
  MusicResolveCache,
  resolveSong
} from '@/services/musicSource/resolver';
const song = { id: 134, name: '王道赋', source: 'netease' } as SongResult;
const media = { url: 'https://example.org/test.mp3' };
function source(key: string, resolve: MusicSourceProvider['resolve']) {
  mocks.providers.push({ name: key, key, resolve } as MusicSourceProvider);
}
describe('source fallback and cancellation', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { api: {} });
    vi.resetAllMocks();
    MusicResolveCache.clearFailedCache(song.id);
    mocks.providers.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('reaches source 35 after misses and a rejected saved preference', async () => {
    mocks.pin.mockReturnValue({ sources: ['blocked'] });
    for (let i = 0; i < 33; i++) source('silent' + i, async () => null);
    source('blocked', async () => {
      throw new SourceAccessRejected(-460);
    });
    source('last', async () => media);
    const result = await resolveSong(song, { diagnosticId: 'a' });
    expect(result?.providerKey).toBe('last');
    expect(result?.attempts[0].detail).toContain('-460');
    expect(result?.attempts.length).toBe(35);
  });
  it('continues an exhausted time budget at the first untried provider after cache expiry', async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 19; i++) source('late' + i, () => new Promise(() => {}));
    source('tail', async () => media);
    const pending = resolveSong(song, { diagnosticId: 'first' });
    await vi.advanceTimersByTimeAsync(12500);
    expect(await pending).toBeNull();
    await vi.advanceTimersByTimeAsync(30000);
    const retry = resolveSong(song, { diagnosticId: 'again' });
    await vi.advanceTimersByTimeAsync(12500);
    expect((await retry)?.providerKey).toBe('tail');
  });
  it('never substitutes a different provider for an explicit source test', async () => {
    const other = vi.fn(async () => media);
    source('wanted', async () => null);
    source('other', other);
    expect(await resolveSong(song, { sourceKeys: ['wanted'], force: true })).toBeNull();
    expect(other).not.toHaveBeenCalled();
  });
  it('retries immediately when the same track is tapped again', async () => {
    const toggled = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(media);
    source('refused', async () => {
      throw new SourceAccessRejected(-460);
    });
    source('recovered', toggled);
    expect(await resolveSong(song, { diagnosticId: 'failed' })).toBeNull();
    expect(getMusicResolveFailure(song)).toContain('-460');
    expect((await resolveSong(song, { diagnosticId: 'retry' }))?.providerKey).toBe('recovered');
    expect(toggled).toHaveBeenCalledTimes(2);
  });
  it('starts the fourth provider promptly and cancels the other attempts without poisoning their caches', async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    for (let i = 0; i < 3; i++)
      source('slow' + i, async (_, __, options) => {
        signals.push(options!.signal!);
        return new Promise((r) => options!.signal!.addEventListener('abort', () => r(null)));
      });
    source('fast', async () => media);
    const pending = resolveSong(song);
    await vi.advanceTimersByTimeAsync(550);
    expect((await pending)?.providerKey).toBe('fast');
    expect(signals.length).toBe(3);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(MusicResolveCache.isInFailedCache(song.id, 'slow1', 'auto')).toBe(false);
  });
  it('does not poison a later playback request when cancelled mid-resolution', async () => {
    const controller = new AbortController();
    source('cancelled', async () => {
      controller.abort();
      return media;
    });
    await expect(resolveSong(song, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError'
    });
    expect(mocks.save).not.toHaveBeenCalled();
    expect(MusicResolveCache.isInFailedCache(song.id, 'cancelled', 'auto')).toBe(false);
  });
});
