import { nextTick, onBeforeUnmount, watch } from 'vue';
import { useRoute } from 'vue-router';

import { usePlayerStore } from '@/store/modules/player';

const detail = '.music-list-page .hero-content .cover-container';
const card =
  '.home-list-card, .artist-card, .artist-item, .album-card, .radio-card, .list-card, .toplist-card, .search-item';
const heroes: Record<string, string> = {
  musicList: detail,
  artistDetail: '.artist-avatar-wrapper .avatar-container',
  podcastRadio: '.radio-cover-wrapper .cover-container'
};

/** Reuse the decoded cover across Vue route changes. */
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

  function cancel() {
    generation++;
    stopWaiting();
    cancelAnimationFrame(frame);
    active?.stop();
  }

  function visible(rect: DOMRect) {
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.top < innerHeight &&
      rect.right > 0 &&
      rect.left < innerWidth
    );
  }
  function radius(element: HTMLElement, box: DOMRect) {
    const value = getComputedStyle(element).borderTopLeftRadius;
    const px = (parseFloat(value) || 0) * (value.endsWith('%') ? box.width / 100 : 1);
    return Math.min(box.width / 2, box.height / 2, px);
  }
  function move(source: HTMLElement | null, destination: () => HTMLElement | null) {
    // A reversal starts at the current presentation rectangle, even mid-flight.
    const start = active?.image ?? source;
    const from = start?.getBoundingClientRect();
    const image =
      active?.image ?? (source instanceof HTMLImageElement ? source : source?.querySelector('img'));
    const url = image?.currentSrc || image?.src;

    const fromRadius = start && from ? radius(start, from) : 0;
    cancel();
    if (
      !from ||
      !visible(from) ||
      !url ||
      !image?.naturalWidth ||
      reduced.matches ||
      document.hidden
    )
      return;
    const id = generation;
    void nextTick(() => {
      if (generation !== id) return;
      const land = () => {
        if (id !== generation || active) return;
        const end = destination();
        if (!end || !end.isConnected) return;
        stopWaiting();
        const to = end.getBoundingClientRect();
        if (!visible(to) || !end.animate) return;
        const copy = new Image();
        copy.src = url;
        copy.alt = '';
        copy.className = 'haru-art-flight';
        Object.assign(copy.style, {
          top: to.y + 'px',
          left: to.x + 'px',
          width: to.width + 'px',
          height: to.height + 'px',
          borderRadius: radius(end, to) + 'px'
        });
        document.body.append(copy);
        const transform = (rect: DOMRect) =>
          'translate3d(' +
          (rect.left - to.left) +
          'px,' +
          (rect.top - to.top) +
          'px,0) scale(' +
          rect.width / to.width +
          ',' +
          rect.height / to.height +
          ')';
        const startFrame = {
          transform: transform(from),
          borderRadius: (fromRadius * to.width) / from.width + 'px'
        };
        const duration = 380;
        const animation = copy.animate(
          [startFrame, { transform: 'none', borderRadius: copy.style.borderRadius }],
          { duration, easing: 'cubic-bezier(.22,.78,.2,1)', fill: 'both' }
        );
        // Reveal the final image before fading the moving artwork. Complementary
        // opacity curves alone would let the canvas flash through the overlap.
        const blend = copy.animate([{ opacity: 1, offset: 0.94 }, { opacity: 0 }], {
          duration,
          fill: 'forwards'
        });
        const hide = end.animate([{ opacity: 0 }, { opacity: 0, offset: 0.88 }, { opacity: 1 }], {
          duration,
          fill: 'both'
        });
        const origin = source?.isConnected
          ? source.animate([{ opacity: 0 }, { opacity: 0 }], { duration, fill: 'both' })
          : null;
        let tracking = 0;
        let fallback: Animation | undefined;
        const resize = new ResizeObserver(queueUpdate);
        const detach = () => {
          cancelAnimationFrame(tracking);
          resize.disconnect();
          document.removeEventListener('scroll', queueUpdate, true);
        };
        const stop = () => {
          detach();
          copy.remove();
          animation.cancel();
          blend.cancel();
          fallback?.cancel();
          hide.cancel();
          origin?.cancel();
          active = undefined;
        };
        function queueUpdate() {
          if (tracking || fallback) return;
          tracking = requestAnimationFrame(() => {
            tracking = 0;
            if (id !== generation || active?.image !== copy) return;
            const next = end?.isConnected ? end.getBoundingClientRect() : null;
            if (!next || !visible(next) || Math.abs(next.top - to.top) > innerHeight * 0.5) {
              // Lost/offscreen target. Restore the real content and fade in place.
              detach();
              animation.pause();
              blend.pause();
              hide.cancel();
              fallback = copy.animate(
                [{ opacity: getComputedStyle(copy).opacity }, { opacity: 0 }],
                { duration: 120, easing: 'ease-out' }
              );
              fallback.onfinish = () => {
                if (active?.image === copy) stop();
              };
              return;
            }
            const effect = animation.effect as KeyframeEffect;
            if (end && effect?.setKeyframes)
              effect.setKeyframes([
                startFrame,
                {
                  transform: transform(next),
                  borderRadius: (radius(end, next) * to.width) / next.width + 'px'
                }
              ]);
          });
        }
        resize.observe(end);
        document.addEventListener('scroll', queueUpdate, { passive: true, capture: true });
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
        observer = new MutationObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(land);
        });
        observer.observe(content, { childList: true, subtree: true });
        deadline = window.setTimeout(stopWaiting, 520);
      }
      frame = requestAnimationFrame(land);
    });
  }

  watch(() => player.musicFull, cancel);
  watch(() => player.playMusic?.id, cancel);
  let tapped: HTMLImageElement | null = null;
  const history = new Map<string, { path: string; url: string; hero: string; artistId?: string }>();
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
        history.set(path, {
          path: previous,
          url: source.src,
          hero,
          artistId: source.closest<HTMLElement>('.artist-card')?.dataset.artistId
        });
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
              (el) =>
                el.src === previousEntry.url &&
                (!previousEntry.artistId ||
                  el.closest<HTMLElement>('.artist-card')?.dataset.artistId ===
                    previousEntry.artistId) &&
                el.closest(card) &&
                visible(el.getBoundingClientRect())
            ) ?? null
        );
      } else cancel();
    }
  );
  function interruptRoute() {
    if (observer) cancel();
  }
  function pause() {
    if (document.hidden) cancel();
  }
  function onBack(event: Event) {
    if ((event as Event & { phase?: string }).phase === 'start') cancel();
  }
  window.addEventListener('haru-back', onBack);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', pause);
  document.addEventListener('pointerdown', interruptRoute, true);
  document.addEventListener('wheel', interruptRoute, true);
  document.addEventListener('click', capture, true);
  window.addEventListener('resize', cancel);
  reduced.addEventListener('change', cancel);
  onBeforeUnmount(() => {
    cancel();
    window.removeEventListener('haru-back', onBack);
    window.removeEventListener('pagehide', cancel);
    document.removeEventListener('visibilitychange', pause);
    document.removeEventListener('click', capture, true);
    document.removeEventListener('pointerdown', interruptRoute, true);
    document.removeEventListener('wheel', interruptRoute, true);
    window.removeEventListener('resize', cancel);
    reduced.removeEventListener('change', cancel);
  });
  return () => sharedPath === route.fullPath;
}
