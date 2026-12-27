<template>
  <div class="lyric-scene" aria-hidden="true">
    <canvas
      :key="revision * 2"
      ref="lights"
      class="cover-lights"
      :width="lightSize"
      :height="lightSize"
      :class="{ ready, light }"
    />
    <canvas
      :key="revision * 2 + 1"
      ref="canvas"
      :width="size"
      :height="size"
      class="lyric-particles"
      :class="{ ready }"
    />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { createMusicSpectrum } from '@/services/musicSpectrum';

import { createCoverLights, lightSize } from './coverLights';
import ParticleWorker from './particle.worker?worker&inline';
import { createRaster, grid, type ParticleFrame, size } from './particleRaster';

const props = defineProps<{ src: string; playing: boolean; light?: boolean }>();
const canvas = ref<HTMLCanvasElement>();
const lights = ref<HTMLCanvasElement>();
let illuminate: ReturnType<typeof createCoverLights>;
const ready = ref(false);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const spectrum = createMusicSpectrum();
let ctx: CanvasRenderingContext2D | null = null;

let pixels: Uint8ClampedArray | undefined;
let lastTime = 0,
  lastFrame = -Infinity;

let worker: Worker | undefined;
let fallback: ReturnType<typeof createRaster> | undefined;
const revision = ref(0);
let frame: ImageData | undefined;
let cost = 0;
let sentAt = 0;
let pending: ParticleFrame | undefined;
let busy = false;
let generation = 0;
let sentGeneration = -1;

function disabled() {
  return (
    document.hidden ||
    reduced.matches ||
    document.documentElement.hasAttribute('data-reduce-motion')
  );
}

function stopWorker() {
  if (worker) {
    worker.onmessage = worker.onerror = null;
    worker.terminate();
  }
  sentGeneration = -1;
  worker = undefined;
  busy = false;
  pending = undefined;
}

async function useFallback() {
  stopWorker();
  // A transferred HTML canvas cannot acquire a local context again.
  revision.value++;
  await nextTick();
  if (!canvas.value) return;
  ctx = canvas.value.getContext('2d');
  fallback = createRaster();
  draw(lastTime, true);
}

// Keep one draw in flight, replacing any queued pose on seek or song change.
function flush() {
  if (!pending || !pixels || busy || disabled() || !canvas.value || !lights.value) return;
  const pose = pending;
  pending = undefined;
  if (fallback) {
    if (!ctx) return;
    frame ??= ctx.createImageData(size, size);
    fallback(pixels, frame.data, pose);
    ctx.putImageData(frame, 0, 0);
    illuminate ??= createCoverLights(lights.value, pixels);
    illuminate?.(pose);
    ready.value = true;
    return;
  }
  try {
    let surface: OffscreenCanvas | undefined, glow: OffscreenCanvas | undefined;
    if (!worker) {
      worker = new ParticleWorker();
      worker.onerror = useFallback;
      worker.onmessage = ({ data }) => {
        busy = false;
        if (generation === data.generation && !disabled()) {
          ready.value = true;
          // Include scheduling and presentation pressure, not just raster CPU time.
          const latency = performance.now() - sentAt;
          cost += (Math.min(40, Math.max(latency, data.elapsed)) - cost) * 0.15;
        }
        flush();
      };
      surface = canvas.value.transferControlToOffscreen();
      glow = lights.value.transferControlToOffscreen();
    }
    busy = true;
    sentAt = performance.now();
    worker.postMessage(
      {
        pose,
        generation,
        pixels: sentGeneration === generation ? undefined : pixels,
        surface,
        glow
      },
      surface && glow ? [surface, glow] : []
    );
    sentGeneration = generation;
  } catch {
    void useFallback();
  }
}

function draw(time: number, force = false) {
  if (!Number.isFinite(time)) return;
  lastTime = time;
  if (!canvas.value || !pixels || disabled()) return;
  // Use display ticks, leaving headroom for uploads on slower WebViews.
  const hz = fallback ? 15 : cost <= 5 ? 120 : cost <= 10 ? 60 : cost <= 16 ? 40 : 30;
  if (!force && props.playing && Math.abs(time - lastFrame) * 1000 < 1000 / hz - 0.6) return;
  if (!force && time === lastFrame) return;
  lastFrame = time;
  const energy = props.playing ? spectrum.sample() : { bass: 0, treble: 0, attack: 0 };
  pending = { time, light: !!props.light, ...energy };
  flush();
}

watch(
  () => props.src,
  async (src, _, cleanup) => {
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    generation++;
    pending = undefined;
    spectrum.release();
    ready.value = false;
    illuminate = undefined;
    pixels = undefined;
    if (!src) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = src;
    try {
      await image.decode();
      if (stale) return;
      const sample = document.createElement('canvas');
      sample.width = sample.height = grid;
      const reader = sample.getContext('2d', { willReadFrequently: true });
      if (!reader) return;
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      reader.drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        grid,
        grid
      );
      pixels = reader.getImageData(0, 0, grid, grid).data;
      draw(lastTime, true);
    } catch {
      /* Leave the normal artwork atmosphere intact for unavailable covers. */
    }
  },
  { immediate: true }
);
function sync() {
  if (disabled() || !props.playing) spectrum.release();
  if (disabled()) {
    pending = undefined;
    lastFrame = -Infinity;
    return;
  }
  if (props.playing || !ready.value || lastFrame !== lastTime) draw(lastTime, true);
}
watch(() => props.playing, sync);
watch(
  () => props.light,
  () => draw(lastTime, true)
);
const preferences = new MutationObserver(sync);
onMounted(() => {
  preferences.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-reduce-motion']
  });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
});
onBeforeUnmount(() => {
  stopWorker();
  preferences.disconnect();
  reduced.removeEventListener('change', sync);
  document.removeEventListener('visibilitychange', sync);
  spectrum.release();
});
defineExpose({ draw });
</script>

<style scoped>
.lyric-scene {
  position: absolute;
  top: 44%;
  left: 50%;
  width: min(132vw, 90svh);
  aspect-ratio: 1;
  pointer-events: none;
  transform: translate(-50%, -50%);
}
.lyric-particles,
.cover-lights {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 450ms;
}
.cover-lights {
  width: 138%;
  height: 138%;
  inset: -19%;
  mask-image:
    radial-gradient(ellipse 47% 72% at 30% 50%, #0004 24%, #0008 52%, #000 88%),
    radial-gradient(ellipse closest-side, #000 67%, transparent);
  mask-composite: intersect;
}
.cover-lights.ready {
  opacity: 0.92;
}
.cover-lights.light.ready {
  opacity: 0.63;
}
.lyric-particles.ready {
  opacity: 0.43;
  mask-image: radial-gradient(ellipse 68% 42% at 42% 50%, #0008, #000e 70%, #000);
}
@media (orientation: landscape) {
  .lyric-scene {
    left: 72%;
    top: 48%;
    width: min(70vw, 111svh);
  }
  .lyric-particles.ready {
    opacity: 0.38;
  }
}
html[data-reduce-motion] .lyric-scene {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .lyric-scene {
    display: none;
  }
}
</style>
