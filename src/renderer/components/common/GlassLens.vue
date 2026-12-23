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
          scale="16"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue';

const id = 'glass-' + useId();
const defs = ref<SVGElement>();
const map = ref('');
let observer: ResizeObserver | undefined;

// R/G store the inward normal of the capsule. Only its bevel bends light.
// A small, static texture survives scrolling and is rebuilt only on resize.
function lensMap(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const pixels = ctx.createImageData(w, h);
  const radius = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(radius, Math.min(w - radius, x + 0.5)) - x - 0.5;
      const dy = radius - y - 0.5;
      const length = Math.hypot(dx, dy);
      const distance = radius - length;
      const power =
        distance >= 0 && distance < 10
          ? Math.sin((Math.PI * distance) / 10) / Math.max(1, length)
          : 0;
      const p = (w * y + x) * 4;
      pixels.data[p] = 128 + 126 * dx * power;
      pixels.data[p + 1] = 128 + 126 * dy * power;
      pixels.data[p + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}
onMounted(() => {
  const parent = defs.value?.parentElement;
  if (!parent || !CSS.supports('backdrop-filter', 'blur(1px) url(#glass)')) return;
  observer = new ResizeObserver(() => {
    const w = parent.offsetWidth,
      h = parent.offsetHeight;
    if (!h || w < h) return;
    map.value = lensMap(w, h);
    if (map.value) parent.style.setProperty('--rim-refraction', 'url(#' + id + ')');
  });
  observer.observe(parent);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  defs.value?.parentElement?.style.removeProperty('--rim-refraction');
});
</script>
