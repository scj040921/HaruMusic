<template>
  <section class="album-shelf">
    <div
      ref="rack"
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
          <span class="sleeve-crop">
            <img
              :src="getImgUrl(album.picUrl, '400y400')"
              alt=""
              draggable="false"
              loading="lazy"
              decoding="async"
            />
          </span>
        </span>
        <span class="spine" aria-hidden="true">
          <span>{{ album.name }}</span>
          <i class="ri-disc-line" />
        </span>
      </button>
    </div>
    <div class="caption">
      <button type="button" class="details" @click="emit('open', current)">
        <span :key="current.id" class="sleeve-label">
          <strong>{{ current.name }}</strong>
          <span>{{ current.artists?.map((a) => a.name).join(' / ') || current.artist?.name }}</span>
        </span>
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
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { Album } from '@/types/album';
import { getImgUrl } from '@/utils';
import { motion } from '@/utils/liquidSpring';

const props = defineProps<{ albums: Album[] }>();
const emit = defineEmits<{ open: [album: Album]; play: [album: Album] }>();
const { t } = useI18n();
const index = ref(0);
const current = computed(() => props.albums[index.value]);
const rack = ref<HTMLElement>();
// Measure the currently visible pose before Vue switches the two widths.
// Move only the affected cases on the compositor, even on rapid reversals.
let moves: Animation[] = [];
watch(index, async (_, __, cleanup) => {
  if (
    document.documentElement.hasAttribute('data-reduce-motion') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    for (const animation of moves) animation.cancel();
    moves = [];
    return;
  }
  const buttons = Array.from(rack.value?.querySelectorAll<HTMLElement>('.case') ?? []);
  const before = buttons.map((button) => button.getBoundingClientRect());
  for (const animation of moves) animation.cancel();
  moves = [];
  let stale = false;
  cleanup(() => {
    stale = true;
  });
  await nextTick();
  if (stale || !rack.value) return;
  const after = buttons.map((button) => button.getBoundingClientRect());
  buttons.forEach((button, i) => {
    if (!after[i].width || !before[i].width) return;
    const dx = before[i].left + before[i].width / 2 - after[i].left - after[i].width / 2;
    if (Math.abs(dx) < 0.1) return;
    moves.push(
      button.animate([{ transform: 'translateX(' + dx + 'px)' }, { transform: 'translateX(0)' }], {
        duration: 390,
        easing: motion.expand
      })
    );
  });
});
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
  --size: min(50cqi, 238px, calc(100cqi - 12px - 49px * var(--others)));
  --spine: min(18cqi, calc((100cqi - 12px - var(--size)) / var(--others) - 5px));
  --turn: 390ms var(--haru-expand, cubic-bezier(0.23, 0.88, 0.23, 1.055));
  display: flex;
  align-items: end;
  position: relative;
  height: calc(var(--size) + 12px);
  padding: 0 6px 5px;
  gap: 5px;
  touch-action: pan-y;
  user-select: none;
  isolation: isolate;
  overflow: clip;
  overflow-clip-margin: 12px;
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
  height: 13px;
  border-radius: 5px;
  background: linear-gradient(180deg, #8a91a21a, #838a9b55 64%, #bec4d052);
  transform: perspective(260px) rotateX(28deg);
}
.rack::after {
  bottom: -4px;
  height: 5px;
  background: linear-gradient(#ffffff88, #9da1ae44), var(--surface-secondary, #eee);
  border-radius: 2px 2px 4px 4px;
  box-shadow:
    0 2px 4px #1d213217,
    0 8px 12px -3px #1d21321f;
}
.rack .case {
  flex: 0 0 var(--spine);
  min-width: 0;
  height: var(--size);
  padding: 0;
  position: relative;
  border-radius: var(--radius-small);
  corner-shape: var(--corner-surface);
  overflow: visible;
  background: transparent;
  transition:
    translate 320ms var(--haru-settle, ease-out),
    scale 280ms var(--haru-settle, ease-out);
}
.rack .case.chosen {
  flex-basis: var(--size);
  z-index: 1;
}
/* Crop a square sleeve around its moving center. The image, type and grooves
   keep their proportions even while reversing halfway through a turn. */
.jacket,
.spine {
  position: absolute;
  left: 50%;
  bottom: 0;
  translate: -50% 0;
  pointer-events: none;
  overflow: hidden;
}
.jacket {
  width: var(--size);
  height: var(--size);
}
.jacket,
.sleeve-crop {
  border-radius: var(--radius-small);
  corner-shape: var(--corner-surface);
  transition: transform var(--turn);
}
.sleeve-crop {
  display: block;
  position: relative;
  background: #42434b;
  overflow: hidden;
  width: 100%;
  height: 100%;
}
.jacket img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--turn);
}
/* Two stationary rounded clips slide in from opposite edges. Counter the
   translations on the photo so its center never travels with the crop. */
.case:not(.chosen) .jacket {
  --trim: calc((var(--size) - var(--spine)) / 2);
  transform: translate(var(--trim), 10px);
}
.case:not(.chosen) .sleeve-crop {
  transform: translate(calc(-2 * var(--trim)), -10px);
}
.case:not(.chosen) img {
  transform: translateX(var(--trim)) scale(1.58);
}
.sleeve-crop::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-small);
  corner-shape: var(--corner-surface);
  background:
    linear-gradient(90deg, #080b1544, #fff7 2px, #fff1 4px, #0002 5%, #fff6 5.6%, transparent 6.2%),
    linear-gradient(128deg, #fff2, transparent 33%, #fff2 34%, transparent 57%);
  box-shadow:
    inset 0 1px 2px #fff5,
    inset 0 -2px 3px #14161b44;
}
.spine {
  width: var(--spine);
  height: calc(var(--size) - 10px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 0 9px;
  border-radius: var(--radius-detail);
  corner-shape: var(--corner-surface);
  color: #fff;
  background:
    linear-gradient(90deg, #15172b99, #13162255 40%, #11142077),
    linear-gradient(165deg, #080c18c0, #11142142 60%, #101322a6);
  box-shadow:
    inset 1px 0 2px #fff5,
    inset 4px 0 1px #fff2,
    inset -2px 0 2px #0004,
    0 3px 4px #13142028;
  transition: opacity 150ms 135ms;
}
.spine > span {
  writing-mode: vertical-rl;
  font-size: clamp(13px, 3.7cqi, 16px);
  font-weight: 550;
  letter-spacing: 0.04em;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 1px 3px #0009;
}
.spine i {
  margin-top: auto;
  font-size: 15px;
  line-height: 1;
  opacity: 0.8;
}
.chosen .spine {
  opacity: 0;
  transition: opacity 85ms;
}
html:not([data-reduce-motion]) .sleeve-label {
  animation: reveal-sleeve 230ms ease-out;
}
@keyframes reveal-sleeve {
  from {
    opacity: 0.4;
    transform: translateY(4px);
  }
}
.caption {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 19px 4px 0;
}
.details {
  min-height: 44px;
  text-align: left;
  min-width: 0;
  flex: 1;
}
.details strong,
.details .sleeve-label > span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.details strong {
  font-size: 17px;
  line-height: 1.45;
}
.sleeve-label {
  display: grid;
}
.details .sleeve-label > span {
  font-size: 13px;
  color: var(--text-secondary, #777);
}
.play {
  border-radius: 50%;
  corner-shape: round;
  flex: none;
  width: 44px;
  height: 44px;
  color: var(--accent, #ee4059);
  background: color-mix(in srgb, currentColor 10%, transparent);
  font-size: 23px;
}
@media (hover: hover) {
  html:not([data-reduce-motion]) .rack .case:hover {
    translate: 0 -5px;
  }
}
html:not([data-reduce-motion]) .rack .case:active {
  scale: 0.97;
}
html[data-reduce-motion] .rack .case,
html[data-reduce-motion] .jacket,
html[data-reduce-motion] .sleeve-crop,
html[data-reduce-motion] .spine,
html[data-reduce-motion] .jacket img {
  transition: none;
}
</style>
