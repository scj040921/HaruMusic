import { Capacitor, registerPlugin } from '@capacitor/core';

import type { ILyric, SongResult } from '@/types/music';
import { matchesMusicQuery } from '@/utils/songIdentity';

import type { DownloadSongInfo } from '../../shared/download';
export type AndroidDownload = {
  taskId: string;
  songInfo: DownloadSongInfo & { source?: string };
  filename: string;
  type: string;
  state: 'queued' | 'downloading' | 'completed' | 'error';
  progress: number;
  loaded: number;
  total: number;
  error?: string;
  uri?: string;
  coverPath?: string;
  createdAt: number;
};
export type DownloadMetadata = { cover?: string; lyric?: ILyric };
export const androidDownloads = registerPlugin<{
  enqueue(options: {
    url: string;
    headers: Record<string, string>;
    filename: string;
    type: string;
    songInfo: DownloadSongInfo;
  }): Promise<{ taskId: string }>;
  list(): Promise<{ tasks: AndroidDownload[] }>;
  remove(options: { taskId: string }): Promise<void>;
  playbackFile(options: { taskId: string }): Promise<{ path: string }>;
  readMetadata(options: { taskId: string }): Promise<{
    songInfo: DownloadSongInfo;
    saved: DownloadMetadata;
    embedded?: { cover?: string; lyrics?: string };
  }>;
  saveMetadata(options: {
    taskId: string;
    metadata: DownloadMetadata;
  }): Promise<{ coverPath: string }>;
  openFolder(): Promise<void>;
}>('HaruDownloads');
export function unwrapDownloadSource(raw: string): {
  url: string;
  headers: Record<string, string>;
} {
  const parsed = new URL(raw);
  if (parsed.hostname === '127.0.0.1' && parsed.pathname === '/__media') {
    const data = JSON.parse(parsed.searchParams.get('d') || '{}');
    const url = new URL(data.url);
    if (!/^https?:$/.test(url.protocol)) throw new Error('下载地址无效');
    return { url: url.href, headers: data.headers || {} };
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('下载地址无效');
  return { url: raw, headers: {} };
}
export const downloadedFileUrl = async (taskId: string) =>
  Capacitor.convertFileSrc((await androidDownloads.playbackFile({ taskId })).path);

export const downloadArtwork = (task: AndroidDownload): string =>
  (task.coverPath && Capacitor.convertFileSrc(task.coverPath)) ||
  task.songInfo.picUrl ||
  task.songInfo.al?.picUrl ||
  '';

export function filterDownloads(tasks: AndroidDownload[], state: string, query = '') {
  return tasks
    .filter(
      (task) =>
        matchesMusicQuery(task.songInfo, query) &&
        (state === '全部' ||
          (state === '已完成'
            ? task.state === 'completed'
            : state === '失败'
              ? task.state === 'error'
              : ['queued', 'downloading'].includes(task.state)))
    )
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Resolve the file lazily when each track starts, keeping bulk playback offline. */
export function toOfflineSong(task: AndroidDownload): SongResult {
  const picUrl = downloadArtwork(task);
  return {
    ...task.songInfo,
    musicFreeItem: undefined,
    id: `android-download:${task.taskId}`,
    picUrl,
    al: { ...task.songInfo.al, picUrl },
    source: 'local'
  } as SongResult;
}
