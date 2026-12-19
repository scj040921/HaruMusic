<template>
  <Teleport to="#layout-main">
    <section
      v-if="mounted || show"
      ref="surface"
      v-bind="$attrs"
      role="dialog"
      aria-modal="true"
      aria-label="正在播放"
      tabindex="-1"
      :class="{ parked: !show && !leaving }"
      :aria-hidden="!show || undefined"
      :inert="!show || undefined"
      @keydown.esc.stop="escape"
    >
      <slot />
    </section>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { dismissTopOverlay } from '@/services/overlayStack';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ show: boolean }>();
const emit = defineEmits<{ 'update:show': [value: boolean] }>();
const mounted = ref(false);
const leaving = ref(false);
let idle: number | undefined;
const surface = ref<HTMLElement>();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let fade: Animation | undefined;
let flight: Animation | undefined;
let foreground: Animation[] = [];
let artwork: HTMLElement | null = null;
let origin: HTMLElement | null = null;

function escape(event: KeyboardEvent) {
  if (!event.defaultPrevented && !dismissTopOverlay()) emit('update:show', false);
}

function stop() {
  fade?.cancel();
  flight?.cancel();
  for (const effect of foreground) effect.cancel();
  foreground = [];
  artwork?.classList.remove('haru-art-flight');
  artwork = null;
  fade = flight = undefined;
}
function settle() {
  leaving.value = false;
  stop();
}

// Sample both presentation values before cancelling either animation. Starting
// both new effects in the same render step keeps a reversal on the same frame.
function change(open: boolean) {
  const layer = surface.value;
  if (!layer) return;
  mounted.value = true;
  const mini = document.querySelector<HTMLElement>('.mobile-mini-controls .mini-song-cover');
  const cover = layer.querySelector<HTMLElement>('.cover-container');
  const style = getComputedStyle(layer);
  const alpha = open && !fade ? 0 : Number(style.opacity);
  const from = (artwork?.isConnected ? artwork : open ? mini : cover)?.getBoundingClientRect();
  const pose = { translate: style.translate, scale: style.scale, clipPath: style.clipPath };
  stop();
  if (open) {
    origin = document.querySelector('.mini-song-info');
    layer.focus({ preventScroll: true });
  } else {
    if (
      origin?.isConnected &&
      (document.activeElement === document.body || layer.contains(document.activeElement))
    )
      origin.focus({ preventScroll: true });
    origin = null;
  }
  const distance = open ? 1 - alpha : alpha;
  if (reduced.matches || !layer.animate || distance < 0.001) return settle();
  const options = {
    duration: (open ? 340 : 300) * Math.sqrt(distance),
    easing: open ? 'cubic-bezier(.19,.82,.23,1)' : 'cubic-bezier(.28,.52,.24,1)',
    fill: 'both' as const
  };
  // A drag/back gesture may already have scaled the entire screen. Hold its
  // last pose through dismissal instead of bouncing to full size before fading.
  const rest = { translate: 'none', scale: 'none', clipPath: 'none' };
  const displaced = pose.scale !== 'none' || pose.translate !== 'none' || pose.clipPath !== 'none';
  const current = layer.animate(
    displaced
      ? [
          { ...pose, opacity: alpha },
          { ...(open ? rest : pose), opacity: open ? 1 : 0 }
        ]
      : [{ opacity: alpha }, { opacity: open ? 1 : 0 }],
    options
  );
  fade = current;
  // Reveal labels only after the background has covered the outgoing page.
  // Derive the fade from the same progress on reversal, including rapid taps.
  const ink = (progress: number) => Math.max(0, Math.min(1, (progress - 0.64) / 0.36));
  const middle = open ? (0.64 - alpha) / distance : (alpha - 0.64) / distance;
  const frames: { opacity: number; offset?: number }[] = [{ opacity: ink(alpha) }];
  if (middle > 0 && middle < 1) frames.push({ opacity: 0, offset: middle });
  frames.push({ opacity: open ? 1 : 0 });
  foreground = Array.from(
    layer.querySelectorAll(
      '.ios-layout-container > .flex-1, .unified-controls, .fullscreen-lyrics'
    ),
    (element) => element.animate(frames, options)
  );
  if (cover && from?.width && mini) {
    const box = cover.getBoundingClientRect();
    const target = open ? from : mini.getBoundingClientRect();
    if (box.width && target.width) {
      const position = (rect: DOMRect) => {
        const scale = Math.min(rect.width / box.width, rect.height / box.height);
        const x = rect.left + rect.width / 2 - box.left - box.width / 2;
        const y = rect.top + rect.height / 2 - box.top - box.height / 2;
        const unit =
          (parseFloat(pose.scale) || 1) * (parseFloat(getComputedStyle(cover).scale) || 1);
        return `translate3d(${x / unit}px,${y / unit}px,0) scale(${scale})`;
      };
      artwork = cover;
      cover.classList.add('haru-art-flight');
      flight = cover.animate(
        [{ transform: position(from) }, { transform: open ? 'none' : position(target) }],
        options
      );
    }
  }
  current.onfinish = () => {
    if (fade === current) settle();
  };
}
watch(
  () => props.show,
  (open) => {
    leaving.value = !open;
  }
);
watch(() => props.show, change, { flush: 'post' });
onMounted(() => {
  if (props.show) change(true);
  else if (window.requestIdleCallback) {
    // Warm one inert layout only when the browser has finished higher-priority
    // work. Opening is never gated on idle, HTTP or an image decode.
    idle = window.requestIdleCallback(() => {
      mounted.value = true;
    });
  }
  window.addEventListener('pagehide', settle);
  window.addEventListener('resize', settle);
  reduced.addEventListener('change', settle);
});
onBeforeUnmount(() => {
  stop();
  if (idle !== undefined) window.cancelIdleCallback(idle);
  window.removeEventListener('pagehide', settle);
  window.removeEventListener('resize', settle);
  reduced.removeEventListener('change', settle);
});
</script>

<style scoped>
section {
  position: fixed;
  inset: 0;
  z-index: 13000;
  overflow: hidden;
  contain: layout paint;
  outline: none;
}
/* Avoid invalidating inherited visibility on every lyric and nested word.
   Both accessibility and pointer/keyboard entry are disabled by inert. */
.parked {
  transform: scale(0);
  opacity: 0;
  pointer-events: none;
}
</style>
