import { onBeforeUnmount } from 'vue';

import { stepLiquidSpring } from '@/utils/liquidSpring';

const targets = [
  '.glass-control',
  '.category-choice',
  '.album-shelf .play',
  '.layout-toggle',
  '.mobile-settings-panel button',
  '.settings-grip > div',
  '.queue-icon',
  '.n-dropdown-option-body',
  '.n-base-select-option',
  '.n-button',
  '.android-update-sheet button',
  '.disclaimer-sheet button',
  '.control-btn',
  '.mini-playback-controls button'
].join(',');

// A single moving light for the primary contact, including teleported menus.
// Never take capture from navigation, native scrolling, or a drawer handle.
export function useGlassPress() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let node: HTMLElement | null = null;
  let bounds: DOMRect;
  let pointer: number | null = null;
  let frame = 0;
  let last = 0;
  const axis = () => ({ position: 0, velocity: 0, target: 0 });
  const x = axis(),
    y = axis(),
    pressure = axis();
  const axes = [x, y, pressure];
  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (node) {
      delete node.dataset.droplet;
      for (const prop of ['scale', 'translate', '--drop-light']) node.style.removeProperty(prop);
    }
    node = null;
    pointer = null;
    for (const state of axes) Object.assign(state, axis());
  }
  function tick(now: number) {
    frame = 0;
    if (
      !node?.isConnected ||
      reduce.matches ||
      document.documentElement.hasAttribute('data-reduce-motion')
    )
      return clear();
    const dt = (now - last) / 1000;
    last = now;
    let moving = false;
    for (const state of axes) {
      Object.assign(state, stepLiquidSpring(state.position, state.velocity, state.target, dt));
      if (Math.abs(state.velocity) > 0.035 || Math.abs(state.target - state.position) > 0.003)
        moving = true;
    }
    if (!moving && pointer === null) return clear();
    const a = x.position,
      b = y.position,
      p = pressure.position;
    const stretch = (Math.abs(a) - Math.abs(b)) * 0.055;
    node.style.setProperty('--drop-light', 50 + a * 62 + '% ' + (50 + b * 62) + '%');
    node.style.scale = 1 - 0.048 * p + stretch + ' ' + (1 - 0.048 * p - stretch);
    node.style.translate = a * 3 + 'px ' + b * 3 + 'px';
    if (moving) frame = requestAnimationFrame(tick);
  }
  function request() {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function move(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    x.target = Math.tanh((2 * (e.clientX - bounds.left)) / bounds.width - 1);
    y.target = Math.tanh((2 * (e.clientY - bounds.top)) / bounds.height - 1);
    request();
  }
  function down(e: PointerEvent) {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      document.documentElement.hasAttribute('data-reduce-motion') ||
      !(e.target instanceof Element)
    )
      return;
    const element = e.target.closest<HTMLElement>(targets);
    if (
      !element ||
      element.matches('.m-button,.m-icon-button') ||
      element.closest(':disabled,[aria-disabled="true"],[inert]')
    )
      return;
    if (node !== element) clear();
    node = element;
    bounds = element.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return clear();
    if (!node.dataset.droplet)
      node.dataset.droplet = getComputedStyle(node).position === 'static' ? 'local' : 'bound';
    node.style.setProperty(
      '--drop-light',
      (100 * (e.clientX - bounds.left)) / bounds.width +
        '% ' +
        (100 * (e.clientY - bounds.top)) / bounds.height +
        '%'
    );
    pointer = e.pointerId;
    pressure.target = 1;
    pressure.velocity = Math.max(pressure.velocity, 12);
    move(e);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer) return;
    pointer = null;
    for (const state of axes) state.target = 0;
    request();
  }
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', clear);
  reduce.addEventListener('change', clear);
  onBeforeUnmount(() => {
    clear();
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', up, true);
    window.removeEventListener('blur', clear);
    reduce.removeEventListener('change', clear);
  });
}
