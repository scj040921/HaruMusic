import { onBeforeUnmount, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { motion } from '@/utils/liquidSpring';

// Keep only the outgoing page and its destination alive. No DOM copies,
// screenshots or delays in navigation, even when the next route is cached.
export function usePageTransition(shared?: () => boolean) {
  const route = useRoute();
  const router = useRouter();
  const position = () => Number(router.options.history.state?.position ?? 0);
  let previous = position();
  let back = false;
  let finishLeave: (() => void) | undefined;
  const interrupted = new WeakMap<Element, Keyframe>();
  const animations = new Map<Element, Animation>();
  const reduced = () =>
    document.hidden || document.documentElement.hasAttribute('data-reduce-motion');

  watch(
    () => route.path,
    () => {
      const next = position();
      back = next < previous;
      previous = next;
      // Complete the oldest departure before the next pair is composed.
      finishLeave?.();
    },
    { flush: 'sync' }
  );

  function stop(el: Element) {
    const effect = animations.get(el);
    if (!effect) return;
    animations.delete(el);
    effect.cancel();
    if (el.hasAttribute('data-scene-leaving')) {
      finishLeave = undefined;
      el.removeAttribute('data-scene-leaving');
      el.removeAttribute('inert');
    }
  }

  function run(el: Element, done: () => void, enter: boolean) {
    stop(el);
    if (reduced() || !el.animate || shared?.()) return done();
    // Leave the outer scroll/gesture host alone. The player's shared cover
    // and Android predictive back own their own coordinates.
    if (!enter) {
      el.setAttribute('data-scene-leaving', '');
      el.setAttribute('inert', '');
    }
    const offset = back ? -1 : 1;
    const pose = interrupted.get(el);
    interrupted.delete(el);
    const effect = el.animate(
      enter
        ? [
            { opacity: 0, transform: 'translate3d(' + offset * 24 + 'px,0,0) scale(.99)' },
            { opacity: 1, offset: 0.54 },
            { opacity: 1, transform: 'none' }
          ]
        : [
            pose ?? { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translate3d(' + -offset * 14 + 'px,0,0) scale(.99)' }
          ],
      { duration: enter ? 325 : 155, easing: enter ? motion.expand : motion.close, fill: 'both' }
    );
    animations.set(el, effect);
    const finish = () => {
      if (animations.get(el) !== effect) return;
      stop(el);
      done();
    };
    if (!enter) finishLeave = finish;
    effect.onfinish = finish;
  }

  onBeforeUnmount(() => animations.forEach((_, el) => stop(el)));
  return {
    css: false,
    onEnter: (el: Element, done: () => void) => run(el, done, true),
    onLeave: (el: Element, done: () => void) => run(el, done, false),
    onEnterCancelled: (el: Element) => {
      if (animations.has(el)) {
        // A second navigation can arrive mid-flight. Start the exit here
        // instead of briefly snapping the page back to fully visible.
        const { opacity, transform } = getComputedStyle(el);
        interrupted.set(el, { opacity, transform });
      }
      stop(el);
    },
    onLeaveCancelled: stop
  };
}
