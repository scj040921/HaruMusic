<template>
  <span v-if="allTime > 0" class="mini-progress" aria-hidden="true">
    <span :style="{ transform: `scaleX(${Math.min(1, Math.max(0, nowTime / allTime))})` }" />
  </span>
</template>

<script setup lang="ts">
// Isolate audio-clock updates from the rest of the player.
import { allTime, nowTime } from '@/hooks/MusicHook';
</script>

<style scoped>
.mini-progress {
  position: absolute;
  pointer-events: none;
  inset: auto 104px 5px 64px;
  height: 2px;
  overflow: hidden;
  background: color-mix(in srgb, var(--text-primary) 12%, transparent);
  border-radius: 999px;
}
.mini-progress > span {
  display: block;
  height: 100%;
  transform-origin: left;
  background: var(--accent, #fa2d48);
}
</style>
