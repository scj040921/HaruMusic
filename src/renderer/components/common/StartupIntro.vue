<template>
  <Teleport to="body"
    ><div
      v-if="visible"
      ref="screen"
      class="startup-intro"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="HaruMusic 开屏"
      @keydown.esc="dismiss"
    >
      <div ref="light" class="intro-aurora" aria-hidden="true" />
      <svg ref="wave" class="intro-wave" viewBox="0 0 600 300" aria-hidden="true">
        <defs>
          <linearGradient id="haru-spectrum">
            <stop stop-color="#fb244c" />
            <stop offset=".31" stop-color="#ff936f" />
            <stop offset=".5" stop-color="white" />
            <stop offset=".69" stop-color="#94c8ff" />
            <stop offset="1" stop-color="#6550ff" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#haru-spectrum)">
          <path
            v-for="n in 21"
            :key="n"
            :d="`M0 ${100 + n * 4} C125 ${305 - n * 7} 174 ${-40 + n * 8} 300 150 S462 ${20 + n * 9} 600 ${178 + n * 2}`"
            :opacity="n === 11 ? 1 : 0.12 + n * 0.012"
            :stroke-width="n === 11 ? 2 : 0.8"
          />
        </g>
      </svg>
      <div ref="mark" class="intro-mark">
        <img src="/icon-192.png" alt="" fetchpriority="high" />
        <h1 ref="title">HaruMusic</h1>
      </div>
      <button ref="skip" class="intro-skip" @click="dismiss">
        进入音乐 <i class="ri-arrow-right-line" aria-hidden="true" />
      </button></div
  ></Teleport>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

import { registerOverlay } from '@/services/overlayStack';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const light = ref<HTMLElement>();
const wave = ref<SVGSVGElement>();
const title = ref<HTMLElement>();
let overlay: ReturnType<typeof registerOverlay> | undefined;
const visible = ref(!sessionStorage.getItem('haru-intro-seen'));
const screen = ref<HTMLElement>(),
  mark = ref<HTMLElement>(),
  skip = ref<HTMLButtonElement>();
let animations: Animation[] = [];
let app: HTMLElement | null = null;
let previousInert = false;
let previousFocus: HTMLElement | null = null;
function dismiss() {
  if (!visible.value) return;
  overlay?.remove();
  reduced.removeEventListener('change', dismiss);
  document.removeEventListener('visibilitychange', dismiss);
  animations.forEach((a) => a.cancel());
  animations = [];
  visible.value = false;
  sessionStorage.setItem('haru-intro-seen', '1');
  if (app) app.inert = previousInert;
  previousFocus?.focus({ preventScroll: true });
}
onMounted(async () => {
  if (!visible.value) return;
  if (reduced.matches || document.hidden || !Element.prototype.animate) {
    dismiss();
    return;
  }
  await nextTick();
  if (!screen.value || !mark.value || !wave.value || !light.value || !title.value) {
    dismiss();
    return;
  }
  overlay = registerOverlay(dismiss, () => screen.value ?? null);
  reduced.addEventListener('change', dismiss);
  document.addEventListener('visibilitychange', dismiss);
  app = document.getElementById('app');
  previousInert = app?.inert || false;
  if (app) app.inert = true;
  previousFocus = document.activeElement as HTMLElement;
  const focusTarget = matchMedia('(pointer: fine)').matches ? skip.value : screen.value;
  focusTarget?.focus({ preventScroll: true });
  // One timeline. Only composite transforms and opacity during cold start.
  const cue = (target: Element, frames: Parameters<Element['animate']>[0]) =>
    target.animate(frames, { duration: 1480, fill: 'both' });
  const settle = 'cubic-bezier(.18,.82,.24,1)';
  const exit = 'cubic-bezier(.52,0,.76,.42)';
  const leave = cue(screen.value, [
    { opacity: 1, offset: 0.81, easing: 'ease-in-out' },
    { opacity: 0 }
  ]);
  animations = [
    leave,
    cue(light.value, [
      { opacity: 0, transform: 'scale(.35,.04)', easing: 'ease-in' },
      { opacity: 1, transform: 'scale(.85,.22)', offset: 0.28, easing: settle },
      { opacity: 0.68, transform: 'scale(1,1)', offset: 0.62, easing: exit },
      { opacity: 0, transform: 'scale(1.5)' }
    ]),
    cue(wave.value, [
      { opacity: 0, transform: 'scale(.14,.01)', easing: settle },
      { opacity: 1, transform: 'scale(.72,.06)', offset: 0.19, easing: settle },
      { opacity: 0.95, transform: 'scale(1,1)', offset: 0.46, easing: 'ease-in-out' },
      { opacity: 0, transform: 'scale(1.65,.42)', offset: 0.84 },
      { opacity: 0, transform: 'scale(1.65,.42)' }
    ]),
    cue(mark.value, [
      { opacity: 0.92, transform: 'scale(.88)', easing: 'ease-in-out' },
      { opacity: 1, transform: 'scale(.8)', offset: 0.21, easing: settle },
      { opacity: 1, transform: 'scale(1.03)', offset: 0.45, easing: settle },
      { opacity: 1, transform: 'scale(1)', offset: 0.75, easing: exit },
      { opacity: 0, transform: 'scale(1.22)' }
    ]),
    cue(title.value, [
      { opacity: 0, transform: 'translateY(12px) scale(.92)' },
      { opacity: 0, transform: 'translateY(12px) scale(.92)', offset: 0.26, easing: settle },
      { opacity: 1, transform: 'none', offset: 0.56 }
    ])
  ];
  leave.finished.then(dismiss, () => {});
});
onBeforeUnmount(dismiss);
</script>
<style scoped>
.startup-intro {
  outline: none;
  position: fixed;
  inset: 0;
  z-index: 1000001;
  display: grid;
  place-items: center;
  background: #050508;
  color: #fff;
  overflow: hidden;
}
.intro-aurora {
  position: absolute;
  width: min(140vw, 960px);
  height: min(96vw, 64vh);
  background:
    radial-gradient(ellipse at 30% 52%, #fe374e9c, transparent 44%),
    radial-gradient(ellipse at 70% 48%, #435cffaa, transparent 44%);
  pointer-events: none;
}
.intro-wave {
  position: absolute;
  width: min(120vw, 1000px);
  mask-image: linear-gradient(
    90deg,
    transparent,
    black 20%,
    black 36%,
    transparent 46%,
    transparent 54%,
    black 64%,
    black 80%,
    transparent
  );
  pointer-events: none;
}
.intro-mark {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  mix-blend-mode: screen;
}
.intro-mark img {
  width: clamp(96px, 28vmin, 128px);
  height: auto;
  filter: contrast(1.75);
  mask-image: linear-gradient(transparent 5%, black 19%, black 83%, transparent 96%);
}
.intro-mark h1 {
  position: absolute;
  top: calc(100% + 16px);
  font-size: clamp(28px, 8vw, 36px);
  font-weight: 700;
  letter-spacing: -0.04em;
  margin: 0;
}
.intro-skip {
  position: absolute;
  bottom: calc(32px + var(--safe-area-inset-bottom, 0px));
  right: 24px;
  min-height: 48px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid #fff3;
  background: #ffffff10;
  color: #fff;
  font-size: 13px;
}
.intro-skip:active {
  transform: scale(0.95);
}
.intro-skip:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 4px;
}
</style>
