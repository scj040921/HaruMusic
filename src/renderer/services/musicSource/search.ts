import type { SongResult } from '@/types/music';

import { getPluginSandboxRunner } from './PluginSandboxRunner';
import { useMusicSourceRegistry } from './registry';
import type { MusicSourceProvider } from './types';

export function mapPluginSearchItems(
  provider: MusicSourceProvider,
  items: unknown[]
): SongResult[] {
  if (!provider.plugin) return [];
  const source = `plugin:${provider.plugin.id}` as const;
  const songs = new Map<string, SongResult>();
  for (const value of items) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const { id, title, artist, artwork, album, duration } = item;
    if (
      (typeof id !== 'string' && typeof id !== 'number') ||
      !String(id).trim() ||
      typeof title !== 'string' ||
      !title.trim()
    )
      continue;
    try {
      if (JSON.stringify(item).length > 8192) continue;
    } catch {
      // The queue and playback history must be able to restore the native item.
      continue;
    }
    const key = `${source}:${id}`;
    const name = title.trim();
    const cover = typeof artwork === 'string' && /^https?:\/\//i.test(artwork) ? artwork : '';
    songs.set(key, {
      id: key,
      name,
      source,
      sourceName: provider.name,
      musicFreeItem: item,
      picUrl: cover,
      ar: typeof artist === 'string' ? [{ name: artist }] : [],
      al: { name: typeof album === 'string' ? album : '', picUrl: cover },
      count: 0,
      dt:
        typeof duration === 'number' && Number.isFinite(duration) && duration > 0
          ? Math.round(duration * 1000)
          : undefined
    } as SongResult);
  }
  return [...songs.values()];
}

/** Limit concurrent searches and emit each source's results as soon as it finishes. */
export async function searchPluginCatalogs(
  keyword: string,
  signal: AbortSignal,
  onBatch: (songs: SongResult[]) => void
): Promise<void> {
  const queue = useMusicSourceRegistry()
    .orderedProviders()
    .filter((provider) => provider.plugin?.dialect === 'musicfree');
  async function searchNext() {
    while (queue.length && !signal.aborted) {
      const provider = queue.shift()!;
      try {
        const runner = await getPluginSandboxRunner(provider.plugin!);
        if (signal.aborted) return;
        const items = await runner.searchMusic(keyword, signal);
        if (!signal.aborted) onBatch(mapPluginSearchItems(provider, items));
      } catch {
        // One slow, unavailable or disabled catalog cannot hide other results.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.length, 4) }, searchNext));
}
