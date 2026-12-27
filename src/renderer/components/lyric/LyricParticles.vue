<template>
  <div class="lyric-scene" aria-hidden="true">
    <canvas
      ref="lights"
      class="cover-lights"
      :width="lightSize"
      :height="lightSize"
      :class="{ ready, light }"
    />
    <canvas ref="canvas" class="lyric-particles" :class="{ ready }" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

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
let buffer: ArrayBuffer | undefined;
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

function present(data: ArrayBuffer, pose: ParticleFrame, glow?: ImageBitmap) {
  ctx?.putImageData(new ImageData(new Uint8ClampedArray(data), size, size), 0, 0);
  const layer = lights.value;
  if (layer && glow) {
    const target = layer.getContext('2d');
    if (target) {
      target.globalCompositeOperation = 'copy';
      target.drawImage(glow, 0, 0);
    }
  } else if (layer && pixels) {
    illuminate ??= createCoverLights(layer, pixels);
    illuminate?.(pose);
  }
  ready.value = true;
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
  buffer = undefined;
}

function useFallback() {
  stopWorker();
  fallback = createRaster();
  draw(lastTime, true);
}

// Transfer one reusable buffer. A busy worker keeps only the latest requested
// pose, so a slow device never plays through a backlog after a seek.
function flush() {
  if (!pending || !pixels || busy || disabled()) return;
  const pose = pending;
  pending = undefined;
  buffer ??= new ArrayBuffer(size * size * 4);
  if (fallback) {
    fallback(pixels, new Uint8ClampedArray(buffer), pose);
    present(buffer, pose);
    return;
  }
  try {
    if (!worker) {
      worker = new ParticleWorker();
      worker.onerror = useFallback;
      worker.onmessage = ({ data }) => {
        busy = false;
        buffer = data.buffer;
        if (generation === data.generation && !disabled())
          present(data.buffer, data.pose, data.glow);
        data.glow?.close();
        flush();
      };
    }
    busy = true;
    worker.postMessage(
      { pose, generation, pixels: sentGeneration === generation ? undefined : pixels, buffer },
      [buffer]
    );
    sentGeneration = generation;
    buffer = undefined;
  } catch {
    useFallback();
  }
}

function draw(time: number, force = false) {
  if (!Number.isFinite(time)) return;
  lastTime = time;
  if (!ctx || !pixels || disabled()) return;
  if (!force && Math.abs(time - lastFrame) < 1 / (fallback ? 15 : 30)) return;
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
    stopWorker();
    return;
  }
  if (props.playing || !ready.value) draw(lastTime, true);
}
watch(() => props.playing, sync);
watch(
  () => props.light,
  () => draw(lastTime, true)
);
const preferences = new MutationObserver(sync);
onMounted(() => {
  const el = canvas.value!;
  el.width = el.height = size;
  ctx = el.getContext('2d');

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
