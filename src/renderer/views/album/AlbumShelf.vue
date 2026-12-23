<template>
  <section class="album-shelf">
    <div
      class="rack"
      :style="{ '--others': Math.max(1, albums.length - 1) }"
      @touchstart.passive="start"
      @touchend.passive="swipe"
      @touchcancel="touch = null"
    >
      <button
        v-for="(album, i) in albums"
        :key="album.id"
        type="button"
        class="list-card case"
        :class="{ chosen: i === index }"
        :aria-label="album.name"
        :aria-pressed="i === index"
        @click="select(i)"
        @keydown.left.prevent="move(-1, $event)"
        @keydown.right.prevent="move(1, $event)"
      >
        <span class="jacket">
          <img :src="getImgUrl(album.picUrl, '400y400')" alt="" draggable="false" loading="lazy" />
          <span class="spine" aria-hidden="true"
            ><span>{{ album.name }}</span></span
          >
        </span>
      </button>
    </div>
    <div class="caption">
      <button type="button" class="details" @click="emit('open', current)">
        <strong>{{ current.name }}</strong>
        <span>{{ current.artists?.map((a) => a.name).join(' / ') || current.artist?.name }}</span>
      </button>
      <button
        type="button"
        class="play"
        :aria-label="t('comp.musicList.playAll') + ' ' + current.name"
        @click="emit('play', current)"
      >
        <i class="ri-play-fill" aria-hidden="true" />
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import type { Album } from '@/types/album';
import { getImgUrl } from '@/utils';

const props = defineProps<{ albums: Album[] }>();
const emit = defineEmits<{ open: [album: Album]; play: [album: Album] }>();
const { t } = useI18n();
const index = ref(0);
const current = computed(() => props.albums[index.value]);
let touch: Touch | null = null;
function start(e: TouchEvent) {
  touch = e.touches.length === 1 ? e.touches[0] : null;
}
function swipe(e: TouchEvent) {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  const dy = e.changedTouches[0].clientY - touch.clientY;
  touch = null;
  if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy) * 1.4) move(dx < 0 ? 1 : -1);
}
function move(step: number, event?: KeyboardEvent) {
  const target = event?.currentTarget as HTMLButtonElement | undefined;
  const buttons = target?.parentElement?.querySelectorAll<HTMLButtonElement>('.case');
  const from = target && buttons ? Array.from(buttons).indexOf(target) : index.value;
  index.value = Math.min(props.albums.length - 1, Math.max(0, from + step));
  buttons?.[index.value].focus({ preventScroll: true });
}
function select(i: number) {
  if (index.value === i) emit('open', current.value);
  else index.value = i;
}
</script>

<style scoped>
.album-shelf {
  container-type: inline-size;
  min-width: 0;
  width: 100%;
  max-width: 540px;
  justify-self: center;
}
.rack {
  --size: min(50cqi, 238px);
  display: flex;
  align-items: end;
  position: relative;
  height: calc(var(--size) + 12px);
  padding: 0 5px 5px;
  gap: 3px;
  touch-action: pan-y;
  user-select: none;
  isolation: isolate;
}
.rack::before,
.rack::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
  z-index: -1;
}
.rack::before {
  bottom: 0;
  height: 14px;
  background: linear-gradient(to bottom, #81889638, #a7b1bf61 55%, #f8fbffb0);
  transform: perspective(90px) rotateX(30deg);
  border-radius: 3px;
}
.rack::after {
  bottom: -5px;
  height: 6px;
  background: linear-gradient(#fff9, #979ead44), var(--surface-secondary, #eee);
  border-radius: 1px 1px 4px 4px;
  box-shadow:
    0 1px 1px #1f304533,
    0 5px 9px #1f30451a;
}
.rack .case {
  flex: 0 0 min(18cqi, calc((100% - var(--size)) / var(--others) - 3px));
  min-width: 0;
  height: var(--size);
  padding: 0;
  position: relative;
  border-radius: 4px;
  transform: perspective(650px) rotateY(-15deg) scaleY(0.94);
  transform-origin: 50% 100%;
  transition:
    flex-basis 450ms cubic-bezier(0.2, 0.78, 0.2, 1),
    translate 250ms ease,
    scale 160ms ease,
    transform 440ms cubic-bezier(0.2, 0.85, 0.2, 1.08);
}
.rack .case.chosen {
  flex-basis: var(--size);
  z-index: 1;
  transform: perspective(650px) rotateY(0deg);
}
.jacket,
.spine,
.jacket::after,
.jacket img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: inherit;
}
.jacket {
  overflow: hidden;
  background: #42434b;
  box-shadow:
    1px 1px 1px #101219a6,
    0 4px 5px #171c2636;
}
.jacket img {
  object-fit: cover;
  transition: scale 420ms;
}
.case:not(.chosen) img {
  scale: 1.7;
}
.spine {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  display: flex;
  align-items: center;
  padding-block: 3px;
  padding-inline: 14px;

  font-size: clamp(12px, 3.6cqi, 16px);
  font-weight: 600;
  color: white;
  letter-spacing: 0.1em;
  white-space: nowrap;
  overflow: hidden;
  background: linear-gradient(90deg, #11161ace, #13161d9a, #151922ce);
  text-shadow: 0 1px 3px #000b;
  transition: opacity 150ms 130ms;
}
.spine > span {
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.jacket::after {
  content: '';
  background:
    linear-gradient(
      90deg,
      #06081188,
      #fff6 2px,
      #fff1 4px,
      transparent 6px,
      transparent 87%,
      #fff3 93%,
      #0005
    ),
    linear-gradient(128deg, #fff2, transparent 36%, #fff2 42%, transparent 46%);
  box-shadow:
    inset 0 1px 1px #fffa,
    inset 0 -2px 2px #14161b75,
    inset 0 0 0 1px #ffffff52;
}
.chosen .jacket {
  box-shadow:
    0 2px 2px #1114,
    0 6px 10px #10172242;
}
.chosen .jacket::after {
  background:
    linear-gradient(90deg, #0005, #fff7 1%, #fff2 2%, #1115 5%, #fff6 5.5%, transparent 6%),
    linear-gradient(125deg, #fff3, transparent 29%, #fff2 32%, transparent 56%);
}
.chosen .spine {
  opacity: 0;
  transition-delay: 0ms;
}
.caption {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 19px 4px 0;
}
.details {
  text-align: left;
  min-width: 0;
  flex: 1;
}
.details strong,
.details span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.details strong {
  font-size: 17px;
  line-height: 1.45;
}
.details span {
  font-size: 13px;
  color: var(--text-secondary, #888);
}
.play {
  flex: none;
  width: 44px;
  height: 44px;
  color: var(--accent, #ee4059);
  background: color-mix(in srgb, currentColor 10%, transparent);
  font-size: 23px;
}
@media (hover: hover) {
  .rack .case:hover {
    translate: 0 -5px;
  }
}
.rack .case:active {
  scale: 0.97;
}
html[data-reduce-motion] .rack .case,
html[data-reduce-motion] .spine,
html[data-reduce-motion] .jacket img {
  transition: none;
}
</style>
