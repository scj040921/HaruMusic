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

import { type PlayerBackPreview, usePlayerBackMotion } from '@/hooks/playerBackMotion';
import { dismissTopOverlay } from '@/services/overlayStack';
import { motion } from '@/utils/liquidSpring';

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
let startFrame = 0;
function cancelStart() {
  cancelAnimationFrame(startFrame);
  startFrame = 0;
}
let foreground: Animation[] = [];
let artwork: HTMLElement | null = null;
let returning: HTMLImageElement | undefined;
let opensForward = true;
let displacedStart = false;
const gesture = usePlayerBackMotion(surface, takeFlight);
let origin: HTMLElement | null = null;

function escape(event: KeyboardEvent) {
  if (!event.defaultPrevented && !dismissTopOverlay()) emit('update:show', false);
}

function stop() {
  cancelStart();
  fade?.cancel();
  flight?.cancel();
  for (const effect of foreground) effect.cancel();
  foreground = [];
  returning?.remove();
  returning = undefined;
  artwork?.classList.remove('haru-art-flight');
  artwork = null;
  fade = flight = undefined;
}
function settle() {
  gesture.clear();
  leaving.value = false;
  stop();
}

function finishFlight() {
  // If the user reversed a dismissal that started partway through a swipe,
  // return to that pose first, then settle the remaining gesture displacement.
  if (props.show && !opensForward && displacedStart) gesture.restore();
  else gesture.clear();
  leaving.value = false;
  stop();
}

function effects(current: Animation) {
  return flight ? [current, flight, ...foreground] : [current, ...foreground];
}

function playTowards(open: boolean) {
  cancelStart();
  const current = fade;
  if (!current) return;
  const direction = open === opensForward ? 1 : -1;
  const time = Number(current.currentTime);
  const duration = Number(current.effect?.getTiming().duration);
  // WAAPI play() at the destination would rewind to the other endpoint.
  if (direction > 0 ? time >= duration : time <= 0) return finishFlight();
  for (const effect of effects(current)) {
    effect.currentTime = time;
    effect.playbackRate = direction;
    effect.play();
  }
}

function takeFlight(): PlayerBackPreview | undefined {
  cancelStart();
  const current = fade;
  if (!current) return;
  const group = effects(current);
  const start = Math.max(0, Number(current.currentTime));
  const closed = opensForward ? 0 : Number(current.effect?.getTiming().duration);
  for (const effect of group) {
    effect.pause();
    effect.currentTime = start;
  }
  // Drive the same group the user sees. Keep part of the distance for commit.
  return {
    seek(progress) {
      if (fade !== current) return;
      const time = start + (closed - start) * progress * 0.65;
      for (const effect of group) effect.currentTime = time;
    },
    cancel() {
      if (fade === current && props.show) playTowards(true);
    }
  };
}

function returnFrames(
  from: DOMRect,
  target: DOMRect,
  topRadius: number,
  startRadius: number,
  endRadius: number,
  initialOpacity: number
) {
  const dx = target.left - from.left;
  const dy = target.top - from.top;
  return [0, 0.25, 0.5, 0.75, 0.9, 0.996, 1].map((offset) => {
    const sx = 1 + offset * (target.width / from.width - 1);
    const sy = 1 + offset * (target.height / from.height - 1);
    // Compensate for transform scale so the visible corner converges
    // to the thumbnail radius rather than flattening to a few pixels.
    const radius = (initial: number, scale: number) => {
      const r = initial + (endRadius - initial) * offset;
      return r / scale + 'px';
    };
    const corners = (scale: number) => {
      const top = radius(topRadius, scale);
      const bottom = radius(startRadius, scale);
      return [top, top, bottom, bottom].join(' ');
    };
    return {
      offset,
      transform:
        'translate3d(' + dx * offset + 'px,' + dy * offset + 'px,0) scale(' + sx + ',' + sy + ')',
      borderRadius: corners(sx) + ' / ' + corners(sy),
      opacity: offset === 1 ? 0 : offset === 0 ? initialOpacity : 1
    };
  });
}

// Sample both presentation values before cancelling either animation. Starting
// both new effects in the same render step keeps a reversal on the same frame.
function change(open: boolean) {
  const layer = surface.value;
  if (!layer) return;
  mounted.value = true;
  const mini = document.querySelector<HTMLElement>('.mobile-mini-controls .mini-song-cover');
  const cover = layer.querySelector<HTMLElement>('.cover-container');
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
  const reduceMotion =
    reduced.matches || document.documentElement.hasAttribute('data-reduce-motion');
  if (fade && !reduceMotion && (!artwork || artwork === cover)) {
    playTowards(open);
    return;
  }
  const style = getComputedStyle(layer);
  const alpha = open ? 0 : Number(style.opacity);
  const from = (open ? mini : cover)?.getBoundingClientRect();
  const pose = { translate: style.translate, scale: style.scale, borderRadius: style.borderRadius };
  stop();
  opensForward = open;
  const distance = open ? 1 - alpha : alpha;
  if (reduceMotion || !layer.animate || distance < 0.001) return settle();
  // Finish layout reads before creating any animation or changing cover classes.
  const box = cover?.getBoundingClientRect();
  const target = open ? from : mini?.getBoundingClientRect();
  const unitScale = cover ? parseFloat(getComputedStyle(cover).scale) || 1 : 1;
  const options = {
    duration: (open ? 390 : 330) * Math.sqrt(distance),
    easing: open ? motion.expand : motion.close,
    fill: 'both' as const
  };
  // A drag/back gesture may already have scaled the entire screen. Hold its
  // last pose through dismissal instead of bouncing to full size before fading.
  const rest = { translate: 'none', scale: 'none', borderRadius: '0px' };
  const displaced = pose.scale !== 'none' || pose.translate !== 'none';
  displacedStart = displaced;
  // A committed predictive gesture already holds the desired pose. Keep it
  // composited through the fade instead of rebuilding the full-screen clip.
  // Inline pointer drags, on the other hand, release their styles after this call.
  const keepGesture = !open && gesture.active();
  const current = layer.animate(
    displaced && !keepGesture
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
      '.ios-layout-container > .flex-1, .unified-controls, .fullscreen-lyrics, .control-btn, .cover-top-edge'
    ),
    (element) => element.animate(frames, options)
  );
  const bar = mini?.closest('.mobile-play-bar');
  // A timer-based CSS fade would carry on after the gesture freezes the cover.
  if (bar) {
    foreground.push(
      bar.animate(
        open
          ? [{ opacity: 1 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }]
          : [
              { opacity: 0 },
              { opacity: 0, offset: 0.48 },
              { opacity: 1, offset: 0.96 },
              { opacity: 1 }
            ],
        options
      )
    );
  }
  if (cover && from?.width && mini) {
    if (box?.width && target?.width) {
      const position = (rect: DOMRect, exact = false) => {
        const sx = rect.width / box.width;
        const sy = rect.height / box.height;
        const scale = exact ? sx + ',' + sy : Math.min(sx, sy);
        const x = rect.left + rect.width / 2 - box.left - box.width / 2;
        const y = rect.top + rect.height / 2 - box.top - box.height / 2;
        const unit = (parseFloat(pose.scale) || 1) * unitScale;
        return `translate3d(${x / unit}px,${y / unit}px,0) scale(${scale})`;
      };
      artwork = cover;
      cover.classList.add('haru-art-flight');
      const image = cover.querySelector('img');
      if (!open && image?.naturalWidth && !cover.classList.contains('record-style')) {
        // The drawer fades and is clipped by the back gesture. Carry the decoded
        // image above it so neither the mask nor the fade can cut the flight short.
        const copy = new Image();
        returning = copy;
        copy.alt = '';
        copy.className = 'player-return';
        copy.crossOrigin = image.crossOrigin;
        copy.src = image.currentSrc || image.src;
        const full = cover.classList.contains('full-style');
        const coverStyle = getComputedStyle(cover);
        const miniStyle = getComputedStyle(mini);
        const unit = from.width / cover.offsetWidth;
        const startRadius = (parseFloat(coverStyle.borderTopLeftRadius) || 0) * unit;
        const endRadius = parseFloat(miniStyle.borderTopLeftRadius) || 0;
        const clip = parseFloat(pose.borderRadius) || 0;
        const topRadius = full ? clip * (parseFloat(pose.scale) || 1) : startRadius;
        Object.assign(copy.style, {
          top: from.y + 'px',
          left: from.x + 'px',
          width: from.width + 'px',
          height: from.height + 'px',
          objectPosition: getComputedStyle(image).objectPosition,
          zIndex: '13001'
        });
        document.body.append(copy);
        const frames = returnFrames(
          from,
          target,
          topRadius,
          startRadius,
          endRadius,
          full ? 0 : alpha
        );
        flight = copy.animate(frames, options);
        // Offsets are eased progress, not elapsed time. Reveal the thumbnail
        // only when both images are within a few pixels of the same position.
        foreground.push(
          // Keep the original full-bleed gradient on its own layer for the
          // first part of the motion. The returning image never rasterizes a mask.
          cover.animate(
            full
              ? [
                  { transform: position(from, true), opacity: 1 },
                  { opacity: 1, offset: 0.2 },
                  { opacity: 0, offset: 0.25 },
                  { transform: position(target, true), opacity: 0 }
                ]
              : [{ opacity: 0 }, { opacity: 0 }],
            options
          ),
          mini.animate(
            [
              { opacity: 0 },
              { opacity: 0, offset: 0.992 },
              { opacity: 1, offset: 0.996 },
              { opacity: 1 }
            ],
            options
          )
        );
      } else {
        // Preserve the opening path when scrubbing it backwards. Compensate
        // for scale so that a half-open cover keeps its rounded silhouette.
        const rounded = open && !cover.classList.contains('record-style');
        const radius = rounded ? parseFloat(getComputedStyle(mini).borderTopLeftRadius) : 0;
        const scale = Math.min(from.width / box.width, from.height / box.height);
        const end = rounded ? getComputedStyle(cover).borderTopLeftRadius : '';
        flight = cover.animate(
          [
            {
              transform: position(from),
              ...(radius > 0 && { borderRadius: radius / scale + 'px' })
            },
            ...(radius ? [{ offset: 0.4, borderRadius: radius / (0.4 + scale * 0.6) + 'px' }] : []),
            {
              transform: open ? 'none' : position(target),
              ...(radius > 0 && { borderRadius: end })
            }
          ],
          options
        );
      }
    }
  }
  // Main-thread corner sampling and composited opacity may otherwise resolve
  // their pending play tasks on different frames after a slow first raster.
  const group = effects(current);
  for (const effect of group) {
    effect.pause();
    effect.currentTime = 0;
  }
  startFrame = requestAnimationFrame((stamp) => {
    startFrame = 0;
    if (fade !== current) return;
    // rAF may deliver an old vsync timestamp after a cold WebView paint.
    // Do not consume the opening motion before the first visible frame.
    const start = Math.max(stamp, performance.now());
    for (const effect of group) effect.startTime = start;
  });
  current.onfinish = () => {
    if (fade === current && current.playState === 'finished') finishFlight();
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
    // A continuous animation can starve idle callbacks. Prewarm the bounded
    // lyric preview after the first paint even when no idle slot appears.
    idle = window.requestIdleCallback(
      () => {
        mounted.value = true;
      },
      { timeout: 200 }
    );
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
  transform: translateZ(0);
  outline: none;
}
section:not(.parked) {
  will-change: transform, opacity;
  isolation: isolate;
}
/* Avoid invalidating inherited visibility on every lyric and nested word.
   Both accessibility and pointer/keyboard entry are disabled by inert. */
.parked {
  transform: scale(0);
  opacity: 0;
  pointer-events: none;
}
</style>
