import { type Ref, watch } from 'vue';

import { motion } from '@/utils/liquidSpring';

export interface PlayerBackPreview {
  seek(progress: number): void;
  cancel(): void;
}

type Begin = (rightEdge: boolean) => PlayerBackPreview | undefined;
const surfaces = new WeakMap<HTMLElement, Begin>();

export function beginPlayerBack(layer: HTMLElement, rightEdge: boolean) {
  return surfaces.get(layer)?.(rightEdge);
}

const rest = { translate: '0px 0px', scale: '1', borderRadius: '0px' };

function poseOf(element: HTMLElement) {
  const style = getComputedStyle(element);
  return {
    translate: style.translate === 'none' ? rest.translate : style.translate,
    scale: style.scale === 'none' ? rest.scale : style.scale,
    borderRadius: style.borderRadius
  };
}

// The system may start another gesture before the previous cancellation settles.
// Sample the current pose before handing off. Opacity belongs solely to the player.
export function usePlayerBackMotion(
  surface: Ref<HTMLElement | undefined>,
  takeFlight: () => PlayerBackPreview | undefined
) {
  let pose: Animation | undefined;

  function clear() {
    pose?.cancel();
    pose = undefined;
  }

  function restore() {
    const layer = surface.value;
    if (!layer) return clear();
    const from = poseOf(layer);
    clear();
    const spring = layer.animate([from, rest], {
      duration: 310,
      easing: motion.settle
    });
    pose = spring;
    spring.onfinish = () => {
      if (pose === spring) clear();
    };
  }

  watch(
    surface,
    (layer, _, cleanup) => {
      if (!layer) return;
      surfaces.set(layer, (rightEdge) => {
        const flight = takeFlight();
        if (flight) return flight;
        const from = poseOf(layer);
        clear();
        const drag = layer.animate(
          [
            from,
            {
              translate: (rightEdge ? '-3vw' : '3vw') + ' 24px',
              scale: '.88',
              borderRadius: '36px'
            }
          ],
          { duration: 240, fill: 'both', easing: 'cubic-bezier(.2,.75,.3,1)' }
        );
        pose = drag;
        drag.pause();
        drag.currentTime = 0;
        return {
          seek(progress) {
            if (pose === drag) drag.currentTime = progress * 240;
          },
          cancel() {
            if (pose === drag) restore();
          }
        };
      });
      cleanup(() => {
        surfaces.delete(layer);
        clear();
      });
    },
    { flush: 'sync' }
  );
  return { clear, restore, active: () => pose?.playState === 'paused' };
}
