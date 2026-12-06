/**
 * 薄请求 ID 追踪器
 * 用于 usePlayerHooks.ts 内部检查请求是否仍为最新。
 * 实际的取消逻辑在 playbackController.ts 中（generation ID）。
 */

import { readonly, shallowRef } from 'vue';

import { updatePlaybackReport } from '@/services/playbackDiagnostics';
import type { SongResult } from '@/types/music';

const pendingTrack = shallowRef<{ song: SongResult; phase: 'preparing' | 'buffering' } | null>(
  null
);
export const pendingPlayback = readonly(pendingTrack);

class PlaybackRequestManager {
  private currentRequestId: string | null = null;
  private counter = 0;
  private controller = new AbortController();

  /**
   * 创建新请求，使之前的请求失效
   */
  createRequest(song: SongResult, showPending = true): string {
    if (this.currentRequestId) updatePlaybackReport(this.currentRequestId, { status: 'cancelled' });
    this.controller.abort();
    this.controller = new AbortController();
    const requestId = `req_${Date.now()}_${++this.counter}`;
    this.currentRequestId = requestId;
    pendingTrack.value = showPending ? { song, phase: 'preparing' } : null;
    console.log(`[RequestManager] 新请求: ${requestId}, 歌曲: ${song.name}`);
    return requestId;
  }

  getSignal(): AbortSignal {
    return this.controller.signal;
  }

  markBuffering(requestId: string): void {
    if (this.isRequestValid(requestId) && pendingTrack.value) {
      pendingTrack.value = { ...pendingTrack.value, phase: 'buffering' };
    }
  }

  getGeneration(): number {
    return this.counter;
  }

  cancelCurrentRequest(): void {
    if (this.currentRequestId) updatePlaybackReport(this.currentRequestId, { status: 'cancelled' });
    this.controller.abort();
    this.counter++;
    this.currentRequestId = null;
    pendingTrack.value = null;
  }

  /**
   * 检查请求是否仍为当前请求
   */
  isRequestValid(requestId: string): boolean {
    return this.currentRequestId === requestId;
  }

  /**
   * 激活请求（兼容旧调用，直接返回 isRequestValid 结果）
   */
  activateRequest(requestId: string): boolean {
    return this.isRequestValid(requestId);
  }

  /**
   * 标记请求完成
   */
  completeRequest(requestId: string): void {
    if (this.currentRequestId === requestId) {
      this.currentRequestId = null;
      pendingTrack.value = null;
    }
    console.log(`[RequestManager] 完成: ${requestId}`);
  }

  /**
   * 标记请求失败
   */
  failRequest(requestId: string): void {
    if (this.currentRequestId === requestId) {
      this.currentRequestId = null;
      pendingTrack.value = null;
      this.controller.abort();
    }
    console.log(`[RequestManager] 失败: ${requestId}`);
  }

  /**
   * 获取当前请求ID
   */
  getCurrentRequestId(): string | null {
    return this.currentRequestId;
  }
}

export const playbackRequestManager = new PlaybackRequestManager();
