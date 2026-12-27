import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { usePlayerStore } from '@/store/modules/player';
import { usePlaylistStore } from '@/store/modules/playlist';
import { motion } from '@/utils/liquidSpring';
import { songKey } from '@/utils/songIdentity';

type Drag = {
  pointer: number;
  cover: HTMLElement;
  drawer: HTMLElement;
  x: number;
  y: number;
  axis?: 'x' | 'y';
  threshold: number;
  distance: number;
  lastTime: number;
  velocity: number;
};

export function useAndroidCoverGesture(dismiss: () => void, tap: (event: Event) => void) {
  const player = usePlayerStore();
  const queue = usePlaylistStore();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const motionReduced = () =>
    reduced.matches || document.documentElement.hasAttribute('data-reduce-motion');
  const direction = ref<-1 | 0 | 1>(0);
  const armed = ref(false);
  const cueTop = ref(0);
  const cueLeft = ref(0);
  const cue = computed(() => {
    const step = direction.value;
    if (!step) return null;
    const fm = player.isFmPlaying;
    const song = fm ? null : queue.peekAdjacent(step);
    return {
      label: fm ? '私人 FM' : step === 1 ? '下一首' : '上一首',
      title: fm ? '换一首' : song?.name || (queue.playList.length ? '已到队尾' : '队列为空'),
      image: song?.picUrl,
      enabled: fm || !!song
    };
  });
  let drag: Drag | null = null;
  let rebound: Animation | undefined;
  let swallowClick = false;
  let incoming: { step: -1 | 1; target?: string } | undefined;

  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    // WebView receives pointer moves before Android claims the back swipe.
    // Do not start a track preview, capture the pointer or spring the artwork
    // back from a drag that belongs to the system navigation edge.
    if (e.pointerType === 'touch' && Math.min(e.clientX, innerWidth - e.clientX) < 24) return;
    const cover = e.currentTarget as HTMLElement;
    const drawer = cover.closest<HTMLElement>('.mobile-now-playing-drawer');
    if (!drawer) return;
    swallowClick = false;
    rebound?.cancel();
    const bounds = cover.getBoundingClientRect();
    const frame = drawer.getBoundingClientRect();
    cueLeft.value = bounds.left + bounds.width / 2 - frame.left;
    cueTop.value = bounds.bottom - frame.top - Math.min(bounds.height * 0.25, 72);
    drag = {
      pointer: e.pointerId,
      cover,
      drawer,
      x: e.clientX,
      y: e.clientY,
      threshold: Math.max(52, Math.min(92, bounds.width * 0.26)),
      distance: 0,
      lastTime: e.timeStamp,
      velocity: 0
    };
    // Capture on the outer element, even if a child image started the drag.
    try {
      cover.setPointerCapture(e.pointerId);
    } catch {
      drag = null;
    }
  }

  function move(e: PointerEvent) {
    const d = drag;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
      swallowClick = true;
      d.axis = Math.abs(dx) > Math.abs(dy) * 1.18 ? 'x' : 'y';
    }
    const horizontal = d.axis === 'x';
    const distance = horizontal ? dx : Math.max(0, dy);
    const dt = e.timeStamp - d.lastTime;
    if (dt > 0 && distance !== d.distance) {
      d.velocity = (distance - d.distance) / dt;
      d.lastTime = e.timeStamp;
    }
    d.distance = distance;
    if (horizontal) {
      direction.value = dx < -8 ? 1 : dx > 8 ? -1 : 0;
      armed.value = !!cue.value?.enabled && Math.abs(dx) >= d.threshold;
      if (motionReduced()) return;
      const pull = Math.tanh(dx / 160) * (cue.value?.enabled ? 108 : 24);
      d.cover.style.translate = pull + 'px 0';
      d.cover.style.rotate = pull / 26 + 'deg';
    } else if (!motionReduced()) {
      const pull = Math.tanh(distance / 320);
      d.drawer.style.translate = '0 ' + pull * 210 + 'px';
      d.drawer.style.scale = String(1 - pull * 0.16);
      d.drawer.style.borderRadius = pull * 64 + 'px';
    }
  }

  function clearMotion(d: Drag, spring: boolean) {
    const node = d.axis === 'x' ? d.cover : d.drawer;
    if (!d.axis || !node.style.translate) return;
    const keys = d.axis === 'x' ? ['translate', 'rotate'] : ['translate', 'scale', 'border-radius'];
    const from: Record<string, string> = {};
    for (const key of keys) {
      from[key === 'border-radius' ? 'borderRadius' : key] = node.style.getPropertyValue(key);
      node.style.removeProperty(key);
    }
    if (spring && !motionReduced()) {
      const rest =
        d.axis === 'x'
          ? { translate: '0 0', rotate: '0deg' }
          : { translate: '0 0', scale: '1', borderRadius: '0px' };
      rebound = node.animate([from, rest], {
        duration: 380,
        easing: motion.settle
      });
    }
  }

  function finish(e?: PointerEvent, commit = false) {
    const d = drag;
    if (!d || (e && d.pointer !== e.pointerId)) return;
    const step = direction.value;
    const enabled = cue.value?.enabled;
    const flick =
      e &&
      e.timeStamp - d.lastTime < 85 &&
      Math.abs(d.distance) >= 34 &&
      d.velocity * Math.sign(d.distance) > 0.65;
    const close = commit && d.axis === 'y' && (d.distance > 106 || flick);
    const skip = commit && enabled && step && (armed.value || flick);
    drag = null;
    direction.value = 0;
    armed.value = false;
    if (d.cover.hasPointerCapture(d.pointer)) d.cover.releasePointerCapture(d.pointer);
    // Some WebViews consume the synthesized click after a captured touch.
    if (commit && !d.axis && e?.pointerType === 'touch') {
      swallowClick = true;
      tap(e);
      return;
    }
    if (close) {
      dismiss();
      // Keep the live rectangle until the shared cover has been measured.
      queueMicrotask(() => clearMotion(d, false));
      return;
    }
    clearMotion(d, true);
    if (skip && step) {
      const song = player.isFmPlaying ? null : queue.peekAdjacent(step);
      const request = { step, target: song ? songKey(song) : undefined };
      incoming = request;
      void Promise.resolve(step > 0 ? player.nextPlay() : player.prevPlay()).finally(() => {
        if (incoming === request) incoming = undefined;
      });
    }
  }

  function reset() {
    finish();
    rebound?.cancel();
    incoming = undefined;
  }

  watch(
    () => songKey(player.playMusic),
    (key) => {
      finish();
      const sign = incoming?.target && incoming.target !== key ? 0 : incoming?.step;
      incoming = undefined;
      const cover = document.querySelector<HTMLElement>('#mobile-drawer-target .cover-container');
      if (!sign || motionReduced() || !cover || !player.musicFull) return;
      rebound?.cancel();
      rebound = cover.animate(
        [
          { translate: sign * 72 + 'px 0', rotate: sign * 3 + 'deg', opacity: 0.4 },
          { translate: '0 0', rotate: '0deg', opacity: 1 }
        ],
        { duration: 410, easing: motion.expand }
      );
    },
    { flush: 'post' }
  );
  watch(() => player.musicFull, reset, { flush: 'post' });
  window.addEventListener('blur', reset);
  window.addEventListener('resize', reset);
  function startBack(event: Event) {
    if ((event as Event & { phase?: string }).phase === 'start') reset();
  }
  window.addEventListener('haru-back', startBack);
  reduced.addEventListener('change', reset);
  onBeforeUnmount(() => {
    reset();
    window.removeEventListener('blur', reset);
    window.removeEventListener('resize', reset);
    window.removeEventListener('haru-back', startBack);
    reduced.removeEventListener('change', reset);
  });
  return {
    cue,
    armed,
    direction,
    cueTop,
    cueLeft,
    events: {
      pointerdown: down,
      pointermove: move,
      pointerup: (e: PointerEvent) => finish(e, true),
      pointercancel: (e: PointerEvent) => finish(e),
      lostpointercapture: (e: PointerEvent) => finish(e),
      dragstart: (e: Event) => e.preventDefault(),
      click: (e: MouseEvent) => {
        if (!swallowClick || e.detail === 0) tap(e);
        swallowClick = false;
      }
    }
  };
}
