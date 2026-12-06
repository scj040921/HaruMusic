import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { pendingPlayback } from '@/services/playbackRequestManager';
import { usePlayerStore } from '@/store/modules/player';

/**
 * 播放控制 composable（播放/暂停、上一首、下一首）
 */
export function usePlaybackControl() {
  const playerStore = usePlayerStore();
  const { t } = useI18n();

  /** 是否正在播放 */
  const isPlaying = computed(() => playerStore.isPlay);
  const playControlLabel = computed(() =>
    t(
      pendingPlayback.value
        ? 'player.cancelPendingPlayback'
        : isPlaying.value
          ? 'player.pause'
          : 'player.play'
    )
  );
  const pendingLabel = computed(() =>
    pendingPlayback.value
      ? t(
          pendingPlayback.value.phase === 'buffering'
            ? 'player.bufferingTrack'
            : 'player.preparingTrack',
          { track: pendingPlayback.value.song.name }
        )
      : ''
  );

  /** 播放/暂停切换 */
  const playMusicEvent = async () => {
    if (pendingPlayback.value) {
      playerStore.cancelPendingPlayback();
      return true;
    }
    // The player store is the source of truth. The old MusicHook singleton can
    // still be empty during the first app restore, leaving lyric controls inert.
    const currentSong = playerStore.playMusic;
    if (!currentSong?.id) return false;
    try {
      return await playerStore.setPlay({ ...currentSong });
    } catch (error) {
      console.error('播放出错:', error);
      return false;
    }
  };

  /** 下一首 */
  const handleNext = () => {
    playerStore.nextPlay();
  };

  /** 上一首 */
  const handlePrev = () => {
    playerStore.prevPlay();
  };

  return {
    isPlaying,
    pendingPlayback,
    pendingLabel,
    playControlLabel,
    playMusicEvent,
    handleNext,
    handlePrev
  };
}
