import { nextTick, onBeforeUnmount, watch } from 'vue';
import { useRoute } from 'vue-router';

import { usePlayerStore } from '@/store/modules/player';

const mini = '.mobile-mini-controls .mini-song-cover';
const playerArt = '#mobile-drawer-target .cover-container';
const detail = '.music-list-page .hero-content .cover-container';
const card = '.home-list-card .aspect-square';

/** Reuse the decoded cover across Vue route changes and the teleported player. */
export function useArtworkMotion() {
  const route = useRoute();
  const player = usePlayerStore();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active: { image: HTMLImageElement; stop: () => void } | undefined;
  let generation = 0;
  let frame = 0;

  function cancel() {
    generation++;
    cancelAnimationFrame(frame);
    active?.stop();
  }
  function move(source: HTMLElement | null, destination: () => HTMLElement | null) {
    // A reversal starts at the current presentation rectangle, even mid-flight.
    const start = active?.image ?? source;
    const from = start?.getBoundingClientRect();
    const image = active?.image ?? source?.querySelector('img');
    const url = image?.currentSrc || image?.src;
    const radius = start ? getComputedStyle(start).borderTopLeftRadius : '';
    cancel();
    if (!from?.width || !url || reduced.matches || from.bottom <= 0 || from.top >= innerHeight)
      return;
    const id = generation;
    void nextTick(() => {
      if (generation !== id) return;
      frame = requestAnimationFrame(() => {
        const end = destination();
        const to = end?.getBoundingClientRect();
        if (!end || !to?.width || to.bottom <= 0 || to.top >= innerHeight || !end.animate) return;
        const copy = new Image();
        copy.src = url;
        const targetImage = end.querySelector('img');
        if (
          targetImage?.complete &&
          targetImage.naturalWidth &&
          targetImage.naturalWidth > (image?.naturalWidth || 0)
        )
          copy.src = targetImage.currentSrc || targetImage.src;
        copy.alt = '';
        copy.className = 'haru-art-flight';
        Object.assign(copy.style, {
          top: to.y + 'px',
          left: to.x + 'px',
          width: to.width + 'px',
          height: to.height + 'px',
          borderRadius:
            Math.min(to.width / 2, parseFloat(getComputedStyle(end).borderTopLeftRadius) || 0) +
            'px'
        });
        document.body.append(copy);
        const sx = from.width / to.width;
        const sy = from.height / to.height;
        const animation = copy.animate(
          [
            {
              transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`,
              borderRadius: Math.min(from.width / 2, parseFloat(radius) || 0) / sx + 'px',
              easing: 'cubic-bezier(.2,.86,.22,1)'
            },
            { transform: 'none' }
          ],
          { duration: 420 }
        );
        copy.animate([{ opacity: 1, offset: 0.7 }, { opacity: 0 }], {
          duration: 420,
          fill: 'forwards'
        });
        // Opacity keeps both endpoints measurable for quick reversals.
        const hide = end.animate([{ opacity: 0 }, { opacity: 0, offset: 0.67 }, { opacity: 1 }], {
          duration: 420
        });
        const origin = source?.isConnected
          ? source.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 340 })
          : null;
        const stop = () => {
          copy.remove();
          animation.cancel();
          hide.cancel();
          origin?.cancel();
          active = undefined;
        };
        active = { image: copy, stop };
        animation.finished.then(
          () => {
            if (id === generation) stop();
          },
          () => {}
        );
      });
    });
  }

  watch(
    () => player.musicFull,
    (open) => {
      move(document.querySelector(open ? mini : playerArt), () =>
        document.querySelector(open ? playerArt : mini)
      );
    }
  );
  watch(() => player.playMusic?.id, cancel);
  let tapped: HTMLElement | null = null;
  let album: { path: string; url: string; detail: string } | undefined;
  function capture(event: MouseEvent) {
    const target = event.target as Element;
    tapped = target.closest('.home-list-card')?.querySelector('.aspect-square') ?? null;
  }
  watch(
    () => route.fullPath,
    (path, previous) => {
      const source = tapped;
      tapped = null;
      if (route.name === 'musicList' && source?.isConnected) {
        const url = source.querySelector('img')?.src;
        if (!url) return;
        album = { path: previous, url, detail: path };
        move(source, () => document.querySelector(detail));
      } else if (album?.path === path && album.detail === previous) {
        const url = album.url;
        move(
          document.querySelector(detail),
          () =>
            Array.from(document.querySelectorAll<HTMLElement>(card)).find(
              (el) => el.querySelector('img')?.src === url
            ) ?? null
        );
        album = undefined;
      } else cancel();
    }
  );
  document.addEventListener('click', capture, true);
  window.addEventListener('resize', cancel);
  reduced.addEventListener('change', cancel);
  onBeforeUnmount(() => {
    cancel();
    document.removeEventListener('click', capture, true);
    window.removeEventListener('resize', cancel);
    reduced.removeEventListener('change', cancel);
  });
}
