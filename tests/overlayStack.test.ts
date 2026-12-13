import { describe, expect, it, vi } from 'vitest';
import { watch } from 'vue';

import {
  dismissTopOverlay,
  registerOverlay,
  topOverlay
} from '../src/renderer/services/overlayStack';

describe('overlay back navigation', () => {
  it('transfers back ownership once and resolves the live preview target lazily', () => {
    const states: boolean[] = [];
    const stop = watch(
      () => Boolean(topOverlay()),
      (enabled) => states.push(enabled),
      { flush: 'sync' }
    );
    const panel = vi.fn(() => null);
    const entry = registerOverlay(vi.fn(), panel);
    const original = topOverlay();
    expect(panel).not.toHaveBeenCalled();
    original?.panel?.();
    expect(panel).toHaveBeenCalledOnce();
    const update = registerOverlay(vi.fn());
    expect(topOverlay()).not.toBe(original);
    update.remove();
    expect(topOverlay()).toBe(original);
    entry.remove();
    stop();
    expect(states).toEqual([true, false]);
  });
  it('dismisses the top sheet before its parent and tolerates repeated cleanup', () => {
    const parentClose = vi.fn(),
      childClose = vi.fn();
    const parent = registerOverlay(() => {
      parentClose();
      parent.remove();
    });
    const child = registerOverlay(() => {
      childClose();
      child.remove();
    });
    expect(parent.isTop()).toBe(false);
    expect(dismissTopOverlay()).toBe(true);
    expect(childClose).toHaveBeenCalledOnce();
    expect(parentClose).not.toHaveBeenCalled();
    child.remove();
    expect(parent.isTop()).toBe(true);
    expect(dismissTopOverlay()).toBe(true);
    expect(parentClose).toHaveBeenCalledOnce();
    expect(dismissTopOverlay()).toBe(false);
  });

  it('removes an unmounted parent without losing an open child', () => {
    const parent = registerOverlay(vi.fn());
    const close = vi.fn();
    const child = registerOverlay(close);
    parent.remove();
    expect(child.isTop()).toBe(true);
    expect(dismissTopOverlay()).toBe(true);
    expect(close).toHaveBeenCalledOnce();
    child.remove();
    expect(dismissTopOverlay()).toBe(false);
  });
});
