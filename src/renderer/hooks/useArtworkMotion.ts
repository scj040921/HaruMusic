import { nextTick, onBeforeUnmount, watch } from 'vue';
import { useRoute } from 'vue-router';

import { usePlayerStore } from '@/store/modules/player';

const mini = '.mobile-mini-controls .mini-song-cover';
const playerArt = '#mobile-drawer-target .cover-container';
const detail = '.music-list-page .hero-content .cover-container';
const card =
  '.home-list-card, .artist-card, .artist-item, .album-card, .radio-card, .list-card, .toplist-card, .search-item';
const heroes: Record<string, string> = {
  musicList: detail,
  artistDetail: '.artist-avatar-wrapper .avatar-container',
  podcastRadio: '.radio-cover-wrapper .cover-container'
};

/** Reuse the decoded cover across Vue route changes and the teleported player. */
export function useArtworkMotion() {
  const route = useRoute();
  const player = usePlayerStore();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active: { image: HTMLImageElement; stop: () => void } | undefined;
  let generation = 0;
  let frame = 0;
  let observer: MutationObserver | undefined;
  let deadline = 0;
  function stopWaiting() {
    observer?.disconnect();
    observer = undefined;
    clearTimeout(deadline);
  }
  let playerFlight: Animation | undefined;
  let liveCover: HTMLElement | null = null;

  function cancel() {
    generation++;
    stopWaiting();
    cancelAnimationFrame(frame);
    active?.stop();
    playerFlight?.cancel();
    playerFlight = undefined;
    liveCover?.classList.remove('haru-art-flight');
    liveCover = null;
  }

  // The mini stays put beneath the drawer. Animate the real artwork in the
  // drawer's fade, without replacing the image or hiding either endpoint.
  function movePlayer(open: boolean) {
    const from = (
      liveCover ?? document.querySelector(open ? mini : playerArt)
    )?.getBoundingClientRect();
    cancel();
    if (reduced.matches || !from?.width || !player.playMusic?.picUrl) return;
    const id = generation;
    void nextTick(() => {
      if (id !== generation) return;
      const cover = document.querySelector<HTMLElement>(playerArt);
      const small = document.querySelector<HTMLElement>(mini);
      if (!cover || !small || !cover.animate) return;
      const box = cover.getBoundingClientRect();
      const end = small.getBoundingClientRect();
      if (!box.width || !box.height || !end.width) return;
      const position = (rect: DOMRect) => {
        const scale = Math.min(rect.width / box.width, rect.height / box.height);
        const x = rect.left - box.left + (rect.width - box.width) / 2;
        const y = rect.top - box.top + (rect.height - box.height) / 2;
        return `translate3d(${x}px,${y}px,0) scale(${scale})`;
      };
      const animation = cover.animate(
        [{ transform: position(from) }, { transform: open ? 'none' : position(end) }],
        {
          duration: 340,
          easing: open ? 'cubic-bezier(.19,.82,.23,1)' : 'cubic-bezier(.25,.5,.2,1)',
          fill: 'both'
        }
      );
      liveCover = cover;
      playerFlight = animation;
      cover.classList.add('haru-art-flight');
      animation.finished.then(
        () => {
          if (playerFlight !== animation) return;
          // Retain the final rectangle through the drawer's last fade frame.
          cover.classList.remove('haru-art-flight');
          if (open) animation.cancel();
          liveCover = null;
          playerFlight = undefined;
        },
        () => {}
      );
    });
  }
  function move(source: HTMLElement | null, destination: () => HTMLElement | null) {
    // A reversal starts at the current presentation rectangle, even mid-flight.
    const start = active?.image ?? source;
    const from = start?.getBoundingClientRect();
    const image =
      active?.image ?? (source instanceof HTMLImageElement ? source : source?.querySelector('img'));
    const url = image?.currentSrc || image?.src;

    cancel();
    if (!from?.width || !url || reduced.matches || from.bottom <= 0 || from.top >= innerHeight)
      return;
    const id = generation;
    void nextTick(() => {
      if (generation !== id) return;
      const land = () => {
        if (id !== generation || active) return;
        const end = destination();
        if (!end) return;
        stopWaiting();
        const to = end.getBoundingClientRect();
        if (!to.width || to.bottom <= 0 || to.top >= innerHeight || !end.animate) return;
        const copy = new Image();
        copy.src = url;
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

              easing: 'cubic-bezier(.22,.78,.2,1)'
            },
            { transform: 'none' }
          ],
          { duration: 420 }
        );
        // Reveal the final image before fading the moving artwork. Complementary
        // opacity curves alone would let the canvas flash through the overlap.
        copy.animate([{ opacity: 1, offset: 0.81 }, { opacity: 0 }], {
          duration: 420,
          fill: 'forwards'
        });
        const hide = end.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], {
          duration: 336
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
      };
      const content = document.querySelector('.mobile-content');
      if (content && !destination()) {
        // Covers can arrive after the route's loading skeleton. Never run a
        // belated animation after the user has moved on or begun scrolling.
        observer = new MutationObserver(land);
        observer.observe(content, { childList: true, subtree: true });
        deadline = window.setTimeout(stopWaiting, 520);
      }
      frame = requestAnimationFrame(land);
    });
  }

  watch(() => player.musicFull, movePlayer);
  watch(() => player.playMusic?.id, cancel);
  let tapped: HTMLImageElement | null = null;
  const history = new Map<string, { path: string; url: string; hero: string }>();
  let sharedPath = '';
  function capture(event: MouseEvent) {
    const target = event.target as Element;
    tapped = target.closest(card)?.querySelector('img') ?? null;
  }
  watch(
    () => route.fullPath,
    (path, previous) => {
      const source = tapped;
      tapped = null;
      sharedPath = '';
      const hero = heroes[String(route.name)];
      const previousEntry = history.get(previous);
      if (source?.isConnected && source.src && hero) {
        history.set(path, { path: previous, url: source.src, hero });
        if (history.size > 16) history.delete(history.keys().next().value!);
        sharedPath = path;
        move(
          source.parentElement?.matches('.aspect-square,.artist-avatar')
            ? source.parentElement
            : source,
          () => document.querySelector(hero)
        );
      } else if (previousEntry?.path === path) {
        sharedPath = path;
        history.delete(previous);
        move(
          document.querySelector(previousEntry.hero),
          () =>
            Array.from(document.querySelectorAll<HTMLImageElement>('.mobile-content img')).find(
              (el) => el.src === previousEntry.url && el.closest(card)
            ) ?? null
        );
      } else cancel();
    }
  );
  function interruptRoute() {
    if (observer || active) cancel();
  }
  document.addEventListener('pointerdown', interruptRoute, true);
  document.addEventListener('wheel', interruptRoute, true);
  document.addEventListener('click', capture, true);
  window.addEventListener('resize', cancel);
  reduced.addEventListener('change', cancel);
  onBeforeUnmount(() => {
    cancel();
    document.removeEventListener('click', capture, true);
    document.removeEventListener('pointerdown', interruptRoute, true);
    document.removeEventListener('wheel', interruptRoute, true);
    window.removeEventListener('resize', cancel);
    reduced.removeEventListener('change', cancel);
  });
  return () => sharedPath === route.fullPath;
}
