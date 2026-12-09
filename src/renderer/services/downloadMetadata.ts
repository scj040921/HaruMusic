import { Capacitor } from '@capacitor/core';

import { androidDownloads, type DownloadMetadata } from './androidDownloads';

const inFlight = new Map<string, Promise<DownloadMetadata>>();
const queued = new Set<string>();
let active = 0;
const MAX_COVER_BYTES = 600 * 1024;

async function fetchCover(url: string): Promise<string | undefined> {
  if (!/^https?:\/\//i.test(url)) return;
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(5000) });
  const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() || '';
  if (
    !response.ok ||
    !response.body ||
    !/^image\/(?:jpeg|png|webp|gif)$/.test(mime) ||
    Number(response.headers.get('Content-Length')) > MAX_COVER_BYTES
  ) {
    await response.body?.cancel();
    return;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_COVER_BYTES) {
        await reader.cancel();
        return;
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) return;
  return new Promise<string>((resolve, reject) => {
    const file = new FileReader();
    file.onload = () => resolve(String(file.result));
    file.onerror = () => reject(file.error);
    file.readAsDataURL(new Blob(chunks, { type: mime }));
  });
}

async function readAndCompleteMetadata(taskId: string): Promise<DownloadMetadata> {
  const { songInfo, saved, embedded } = await androidDownloads.readMetadata({ taskId });
  const savedCover = saved.cover && Capacitor.convertFileSrc(saved.cover);
  if (saved.lyric && savedCover) return { lyric: saved.lyric, cover: savedCover };

  const [lyric, cover] = await Promise.all([
    (async () => {
      if (saved.lyric) return saved.lyric;
      const { parseFileLyrics, loadTrackLyrics } = await import('@/hooks/usePlayerHooks');
      return (
        parseFileLyrics(embedded?.lyrics) ||
        (await loadTrackLyrics(songInfo, AbortSignal.timeout(5000)))
      );
    })().catch(() => saved.lyric),
    (async () => {
      if (saved.cover) return undefined;
      if (embedded?.cover) return embedded.cover;
      const { getImgUrl } = await import('@/utils');
      return await fetchCover(getImgUrl(songInfo.picUrl || songInfo.al?.picUrl, '512y512'));
    })().catch(() => undefined)
  ]);
  const updated =
    (lyric && lyric !== saved.lyric) || cover
      ? await androidDownloads
          .saveMetadata({ taskId, metadata: { lyric, cover } })
          .catch(() => undefined)
      : undefined;
  return {
    lyric,
    cover: updated?.coverPath ? Capacitor.convertFileSrc(updated.coverPath) : savedCover
  };
}

export function prepareDownloadMetadata(taskId: string): Promise<DownloadMetadata> {
  const existing = inFlight.get(taskId);
  if (existing) return existing;
  const pending = readAndCompleteMetadata(taskId).finally(() => inFlight.delete(taskId));
  inFlight.set(taskId, pending);
  return pending;
}

function drainMetadataQueue(): void {
  while (active < 2 && queued.size) {
    const next = queued.values().next().value!;
    queued.delete(next);
    active++;
    void prepareDownloadMetadata(next)
      .catch(() => undefined)
      .finally(() => {
        active--;
        drainMetadataQueue();
      });
  }
}

export function queueDownloadMetadata(taskId: string): void {
  if (inFlight.has(taskId)) return;
  queued.add(taskId);
  drainMetadataQueue();
}
