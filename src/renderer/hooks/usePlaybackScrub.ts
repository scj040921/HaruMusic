import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

import { allTime, nowTime } from '@/hooks/MusicHook';
import { audioService } from '@/services/audioService';
import { usePlayerStore } from '@/store/modules/player';
import { secondToMinute } from '@/utils';
import { sameSong, songKey } from '@/utils/songIdentity';

export function usePlaybackScrub() {
  const player = usePlayerStore();
  const duration = computed(() =>
    Number.isFinite(allTime.value) && allTime.value > 0 ? allTime.value : 0
  );
  const preview = ref<number | null>(null);
  const displayTime = computed(() => clamp(preview.value ?? nowTime.value));
  const percentage = computed(() =>
    duration.value ? (displayTime.value / duration.value) * 100 : 0
  );
  const valueText = computed(
    () => `${secondToMinute(displayTime.value)} / ${secondToMinute(duration.value)}`
  );
  let gesture: {
    id: number;
    element: HTMLElement;
    left: number;
    width: number;
    media: HTMLAudioElement;
  } | null = null;

  function clamp(seconds: number) {
    return Number.isFinite(seconds) ? Math.max(0, Math.min(duration.value, seconds)) : 0;
  }

  function currentMedia() {
    const media = audioService.getCurrentSound();
    return duration.value &&
      media?.src &&
      sameSong(audioService.getCurrentTrack(), player.playMusic)
      ? media
      : null;
  }

  function timeAt(clientX: number) {
    return gesture ? clamp(((clientX - gesture.left) / gesture.width) * duration.value) : 0;
  }

  function cancel() {
    const active = gesture;
    gesture = null;
    preview.value = null;
    if (active?.element.hasPointerCapture(active.id))
      active.element.releasePointerCapture(active.id);
  }

  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    const media = currentMedia();
    if (!media) return;
    const element = event.currentTarget as HTMLElement;
    const bounds = element.getBoundingClientRect();
    if (!bounds.width) return;
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    element.focus({ preventScroll: true });
    gesture = { id: event.pointerId, element, left: bounds.left, width: bounds.width, media };
    preview.value = timeAt(event.clientX);
  }

  function pointerMove(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.media !== currentMedia()) return cancel();
    preview.value = timeAt(event.clientX);
  }

  function pointerUp(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    const target = timeAt(event.clientX);
    const stillCurrent = gesture.media === currentMedia();
    cancel();
    if (stillCurrent) audioService.seek(target);
  }

  function pointerCancel(event: PointerEvent) {
    if (gesture?.id === event.pointerId) cancel();
  }

  function keyDown(event: KeyboardEvent) {
    const step = event.shiftKey ? 30 : 5;
    const offsets: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: 30,
      PageDown: -30
    };
    if (event.key === 'Escape' && gesture) {
      event.preventDefault();
      event.stopPropagation();
      cancel();
      return;
    }
    if (event.key !== 'Home' && event.key !== 'End' && !Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!currentMedia()) return;
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? duration.value
          : nowTime.value + offsets[event.key];
    cancel();
    audioService.seek(clamp(target));
  }

  watch(() => songKey(player.playMusic), cancel, { flush: 'sync' });
  onMounted(() => {
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
  });
  onUnmounted(() => {
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    cancel();
  });

  return {
    duration,
    displayTime,
    percentage,
    valueText,
    isDragging: computed(() => preview.value !== null),
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel,
    keyDown,
    cancel
  };
}
