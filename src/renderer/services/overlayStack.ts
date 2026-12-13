import { shallowReactive } from 'vue';

type Overlay = { close: () => void; panel?: () => HTMLElement | null };
const overlays = shallowReactive<Overlay[]>([]);

export function topOverlay() {
  return overlays.at(-1);
}

export function registerOverlay(close: () => void, panel?: Overlay['panel']) {
  const overlay = { close, panel };
  overlays.push(overlay);
  return {
    isTop: () => overlays.at(-1) === overlay,
    remove: () => {
      const index = overlays.indexOf(overlay);
      if (index >= 0) overlays.splice(index, 1);
    }
  };
}

/** Native Back dismisses the foremost sheet before navigating the player/page. */
export function dismissTopOverlay(): boolean {
  const overlay = topOverlay();
  if (!overlay) return false;
  overlay.close();
  return true;
}
