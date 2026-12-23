<template>
  <canvas ref="canvas" class="lyric-particles" :class="{ ready }" aria-hidden="true" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { createMusicSpectrum } from '@/services/musicSpectrum';

const props = defineProps<{ src: string; playing: boolean; light?: boolean }>();
const canvas = ref<HTMLCanvasElement>();
const ready = ref(false);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const spectrum = createMusicSpectrum();
// Keep cost independent of WebView DPR. Each sample owns a small soft dot
// in one reusable raster, with extra space for bass excursions at the edges.
const grid = 128;
const pitch = 5;
const size = grid * pitch + 128;
const center = size / 2;
const dots = Array.from({ length: grid * grid }, (_, i) => {
  const x = ((i % grid) + 0.5 - grid / 2) * pitch;
  const y = (Math.floor(i / grid) + 0.5 - grid / 2) * pitch;
  const seed = Math.sin(i * 78.233 + 1.21) * 43758.545;
  const depth = seed - Math.floor(seed);
  const distance = Math.hypot(x, y);
  return {
    x,
    y,
    depth,
    phase: depth * 6.28,
    ring: distance * 0.043,
    edge: Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - 252) / 68)
  };
});
const brushes = [1.65, 2.1, 2.5, 3].map((radius) => {
  const stamp: { offset: number; alpha: number }[] = [];
  for (let y = -3; y <= 3; y++)
    for (let x = -3; x <= 3; x++) {
      const a = Math.min(1, Math.max(0, radius - Math.hypot(x, y)));
      if (a) stamp.push({ offset: 4 * (x + y * size), alpha: a });
    }
  return stamp;
});
let ctx: CanvasRenderingContext2D | null = null;
let frame: ImageData;
let pixels: Uint8ClampedArray | undefined;
let lastTime = 0,
  lastFrame = -Infinity;

function draw(time: number, force = false) {
  if (!Number.isFinite(time)) return;
  lastTime = time;
  if (
    !ctx ||
    !pixels ||
    document.hidden ||
    reduced.matches ||
    document.documentElement.hasAttribute('data-reduce-motion')
  )
    return;
  if (!force && Math.abs(time - lastFrame) < 1 / 30) return;
  lastFrame = time;
  const light = props.light;
  const { bass, treble, attack } = props.playing
    ? spectrum.sample()
    : { bass: 0, treble: 0, attack: 0 };
  const beat = 0.06 * bass + 0.056 * attack;
  const out = frame.data;
  out.fill(0);
  for (let i = 0; i < dots.length; i++) {
    const { x, y, depth, phase, ring, edge } = dots[i];
    const k = i * 4;
    const r = pixels[k],
      g = pixels[k + 1],
      b = pixels[k + 2];
    const luma = (0.26 * r + 0.63 * g + 0.11 * b) / 255;
    const wave = Math.sin(ring - time * 2.3);
    const expansion =
      1 + beat * (0.4 + 0.6 * depth) + wave * (0.008 + 0.018 * attack) + 0.012 * (luma - 0.5);
    const scatter = (1.4 + edge * edge * 14 + treble * 8) * (depth + 0.24);
    const px = Math.round(center + x * expansion + Math.cos(phase + time * 0.65) * scatter);
    const py = Math.round(center + y * expansion + Math.sin(phase + time * 0.74) * scatter);
    if (px < 3 || py < 3 || px >= size - 3 || py >= size - 3) continue;
    const base = 4 * (py * size + px);
    const energy = light ? 1 - luma : luma;
    const intensity =
      (0.53 + 0.42 * energy + 0.18 * attack) * (1 - 0.84 * edge * edge) * pixels[k + 3];
    const brush = brushes[Math.min(3, Math.floor(0.48 + energy * 2 + depth + 0.7 * treble))];
    for (const { offset, alpha } of brush) {
      const p = base + offset;
      const opacity = alpha * intensity;
      if (out[p + 3] >= opacity) continue;
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = opacity;
    }
  }
  ctx.putImageData(frame, 0, 0);
  ready.value = true;
}

watch(
  () => props.src,
  async (src, _, cleanup) => {
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    ready.value = false;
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
      const reader = sample.getContext('2d');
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
  if (
    document.hidden ||
    !props.playing ||
    reduced.matches ||
    document.documentElement.hasAttribute('data-reduce-motion')
  )
    spectrum.release();
  if (!document.hidden && (props.playing || !ready.value || lastFrame === -Infinity))
    draw(lastTime, true);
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
  if (ctx) frame = ctx.createImageData(size, size);
  preferences.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-reduce-motion']
  });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
});
onBeforeUnmount(() => {
  preferences.disconnect();
  reduced.removeEventListener('change', sync);
  document.removeEventListener('visibilitychange', sync);
  spectrum.release();
});
defineExpose({ draw });
</script>

<style scoped>
.lyric-particles {
  position: absolute;
  top: 44%;
  left: 50%;
  width: min(132vw, 90svh);
  aspect-ratio: 1;
  pointer-events: none;
  transform: translate(-50%, -50%);
  opacity: 0;
  transition: opacity 450ms;
}
.lyric-particles.ready {
  opacity: 0.48;
}
@media (orientation: landscape) {
  .lyric-particles {
    left: 72%;
    top: 48%;
    width: min(70vw, 111svh);
  }
  .lyric-particles.ready {
    opacity: 0.42;
  }
}
html[data-reduce-motion] .lyric-particles {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .lyric-particles {
    display: none;
  }
}
</style>
