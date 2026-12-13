<template>
  <div class="artwork-deck" :class="{ panoramic: full, fanned: layers.length && !full }">
    <div v-if="layers.length" class="deck-layers" aria-hidden="true">
      <img
        v-for="layer in layers"
        :key="layer.key"
        :class="{ forward: layer.step === 1, approaching: layer.step === direction }"
        :src="layer.url"
        alt=""
        draggable="false"
        decoding="async"
        @error="hideMissing"
      />
    </div>
    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { usePlayerStore } from '@/store/modules/player';
import { usePlaylistStore } from '@/store/modules/playlist';
import { getImgUrl } from '@/utils';
import { sameSong, songKey } from '@/utils/songIdentity';

const props = defineProps<{ full: boolean; direction?: number; enabled: boolean }>();
const player = usePlayerStore();
const queue = usePlaylistStore();
const layers = computed(() => {
  if (!props.enabled || player.isFmPlaying || queue.playList.length < 2) return [];
  const result: { key: string; url: string; step: number }[] = [];
  for (const step of [1, -1] as const) {
    const item = queue.peekAdjacent(step);
    if (!item?.picUrl || sameSong(item, player.playMusic)) continue;
    const key = songKey(item);
    if (result.some((l) => l.key === key) && props.direction !== step) continue;
    if (result.some((l) => l.key === key)) result.pop();
    result.push({ key, step, url: getImgUrl(item.picUrl, '500y500') });
  }
  return result;
});
function hideMissing(event: Event) {
  (event.currentTarget as HTMLImageElement).hidden = true;
}
</script>

<style scoped>
.artwork-deck {
  display: contents;
}
html[data-android-app] .artwork-deck {
  display: grid;
  position: relative;
  width: 100%;
  place-items: center;
  flex-shrink: 0;
  isolation: isolate;
}
html[data-android-app] .artwork-deck > :deep(.cover-container) {
  grid-area: 1/1;
  position: relative;
}
.deck-layers {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: grid;
  place-items: center;
  z-index: -1;
}
.deck-layers img {
  grid-area: 1/1;
  width: auto;
  height: 100%;
  max-width: 100%;
  min-height: 0;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--radius-cover);
  corner-shape: var(--corner-surface);
  opacity: 0.78;
  transform: translate3d(-10%, 0, 0) rotate(-7deg) scale(0.88);
  box-shadow: 0 8px 16px #0003;
}
.deck-layers .forward {
  transform: translate3d(10%, 0, 0) rotate(7deg) scale(0.88);
}
.deck-layers .approaching {
  z-index: 1;
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(0.96);
}
.panoramic .deck-layers img {
  width: 100%;
  opacity: 0;
  mask-image: linear-gradient(black 60%, transparent);
}
.panoramic .deck-layers img.approaching {
  opacity: 1;
}
.artwork-deck:has(.haru-art-flight) .deck-layers {
  opacity: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .deck-layers {
    transition: opacity 200ms ease;
  }
  .deck-layers img {
    transition:
      transform 360ms cubic-bezier(0.2, 0.76, 0.24, 1),
      opacity 180ms ease;
  }
}
@media (prefers-reduced-motion: reduce) {
  .deck-layers img.approaching {
    transition: none;
  }
}
</style>
