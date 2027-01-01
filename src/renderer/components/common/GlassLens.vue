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
import GlassWorker from './glass.worker?worker&inline';
import { paintLens } from './glassTexture';

// Cache in-flight encodes too. A rotated bar can return to its original
// dimensions before the first texture has even been decoded.
const textures = new Map<string, Promise<string>>();
function lensMap(w: number, h: number) {
  const smooth = w > h && CSS.supports('corner-shape', 'superellipse(1.5)');
  const key = w + 'x' + h;
  const cached = textures.get(key);
  if (cached) return cached;
  const texture = new Promise<string>((resolve) => {
    const read = (blob: Blob | null) => {
      if (!blob) return resolve('');
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    };
    let worker: Worker | undefined;
    const fallback = () => {
      worker?.terminate();
      const paint = () => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve('');
        paintLens(ctx, w, h, smooth);
        canvas.toBlob(read);
      };
      if (window.requestIdleCallback) window.requestIdleCallback(paint, { timeout: 400 });
      else window.setTimeout(paint);
    };
    try {
      if (typeof OffscreenCanvas === 'undefined') return fallback();
      worker = new GlassWorker();
      worker.onerror = fallback;
      worker.onmessage = ({ data }) => {
        if (!data) return fallback();
        worker?.terminate();
        read(data);
      };
      worker.postMessage({ w, h, smooth });
    } catch {
      fallback();
    }
  });
  if (textures.size >= 8) textures.delete(textures.keys().next().value!);
  textures.set(key, texture);
  return texture;
}
</script>
<script setup lang="ts">
import { inject, onMounted, ref, type Ref, useId, watch } from 'vue';

const props = defineProps<{ diameter?: number }>();
const id = 'glass-' + useId();
const defs = ref<SVGElement>();
const map = ref('');
const strength = ref(0);
const reduceTransparency = inject<Ref<boolean>>('reduceTransparency', ref(false));
onMounted(() => {
  const parent = defs.value?.parentElement;
  if (!parent || !CSS.supports('backdrop-filter', 'blur(1px) url(#glass)')) return;
  const property = props.diameter ? '--button-refraction' : '--rim-refraction';
  watch(
    reduceTransparency,
    (reduced, _, onCleanup) => {
      if (reduced) return;
      let observer: ResizeObserver | undefined;
      let resizeTimer: number | undefined;
      let revision = 0;
      onCleanup(() => {
        revision++;
        window.clearTimeout(resizeTimer);
        observer?.disconnect();
        parent.style.removeProperty(property);
        map.value = '';
        strength.value = 0;
      });
      let previousWidth = 0,
        previousHeight = 0;
      const update = async (w: number, h: number) => {
        if (!h || w < h || (w === previousWidth && h === previousHeight)) return;
        previousWidth = w;
        previousHeight = h;
        const token = ++revision;
        const data = await lensMap(w, h);
        if (token !== revision || !data) return;
        strength.value = Math.min(34, Math.round(h * 0.55));
        map.value = data;
        parent.style.setProperty(property, 'url(#' + id + ')');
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
    },
    { immediate: true }
  );
});
</script>
