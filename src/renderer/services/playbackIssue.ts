import { shallowRef } from 'vue';

import type { SongResult } from '@/types/music';

export const playbackIssue = shallowRef<{
  song: SongResult;
  reason: string;
  startTime: number;
} | null>(null);
