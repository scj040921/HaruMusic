<template>
  <svg
    ref="defs"
    width="0"
    height="0"
    aria-hidden="true"
    style="position: absolute; pointer-events: none"
  >
    <defs>
      <filter :id="id" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feImage
          v-if="map"
          :href="map"
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          result="normals"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="normals"
          :scale="strength"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
</template>
<script lang="ts">
// A handful of stable bar sizes are reused when switching tabs and rotating.
const textures = new Map<string, string>();
</script>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';

const props = defineProps<{ diameter?: number }>();
const id = 'glass-' + useId();
const defs = ref<SVGElement>();
const map = ref('');
const strength = ref(0);
let observer: ResizeObserver | undefined;
let resizeTimer: number | undefined;

// R/G store the inward normal of the capsule. Only its bevel bends light.
// A small, static texture survives scrolling and is rebuilt only on resize.
function lensMap(w: number, h: number) {
  const key = w + 'x' + h;
  const cached = textures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  const pixels = ctx.createImageData(w, h);
  const radius = h / 2;
  const bevel = Math.min(16, h * 0.245);
  const words = new Uint32Array(pixels.data.buffer);
  const straightStart = Math.ceil(radius - 0.5);
  const straightEnd = w - straightStart;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(radius, Math.min(w - radius, x + 0.5)) - x - 0.5;
      const dy = radius - y - 0.5;
      const length = Math.hypot(dx, dy);
      const distance = radius - length;
      // Smooth return to a flat center. The strongest bend sits just
      // inside the edge, so the label area stays undistorted.
      const t = Math.min(1, Math.max(0, distance / bevel));
      const power = (6.75 * t * (1 - t) ** 2) / Math.max(1, length);
      const p = (w * y + x) * 4;
      pixels.data[p] = 128 + 126 * dx * power;
      pixels.data[p + 1] = 128 + 126 * dy * power;
      pixels.data[p + 3] = 255;
      // The straight portion of a capsule has the same normal across a row.
      // Repeat the computed RGBA bytes without re-evaluating its bevel.
      if (x === straightStart && straightEnd > x + 1) {
        const start = w * y + x;
        words.fill(words[start], start + 1, w * y + straightEnd);
        x = straightEnd - 1;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const data = canvas.toDataURL();
  if (textures.size >= 8) textures.delete(textures.keys().next().value!);
  textures.set(key, data);
  return data;
}
onMounted(() => {
  const parent = defs.value?.parentElement;
  if (!parent || !CSS.supports('backdrop-filter', 'blur(1px) url(#glass)')) return;
  let previousWidth = 0,
    previousHeight = 0;
  const update = (w: number, h: number) => {
    if (!h || w < h || (w === previousWidth && h === previousHeight)) return;
    previousWidth = w;
    previousHeight = h;
    strength.value = Math.min(34, Math.round(h * 0.55));
    map.value = lensMap(w, h);
    if (map.value)
      parent.style.setProperty(
        props.diameter ? '--button-refraction' : '--rim-refraction',
        'url(#' + id + ')'
      );
  };
  if (props.diameter) {
    // The whole header shares one fixed-size optical map across its buttons.
    update(props.diameter, props.diameter);
    return;
  }
  observer = new ResizeObserver(() => {
    const w = parent.offsetWidth,
      h = parent.offsetHeight;
    window.clearTimeout(resizeTimer);
    // The SVG stretches with the bar while a sidebar or window is resizing.
    // Re-map the radii just once when the new width settles.
    if (previousWidth) resizeTimer = window.setTimeout(() => update(w, h), 90);
    else update(w, h);
  });
  observer.observe(parent);
});
onBeforeUnmount(() => {
  window.clearTimeout(resizeTimer);
  observer?.disconnect();
  defs.value?.parentElement?.style.removeProperty(
    props.diameter ? '--button-refraction' : '--rim-refraction'
  );
});
</script>
