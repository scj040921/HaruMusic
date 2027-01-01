import { createPinia, setActivePinia } from 'pinia';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

import { useScrollTitle } from '@/hooks/useScrollTitle';
import { useNavTitleStore } from '@/store/modules/navTitle';

const hooks = vi.hoisted(() => ({
  mount: vi.fn(),
  activate: vi.fn(),
  deactivate: vi.fn(),
  unmount: vi.fn()
}));
vi.mock('vue', async (original) => ({
  ...(await original<typeof import('vue')>()),
  onMounted: hooks.mount,
  onActivated: hooks.activate,
  onDeactivated: hooks.deactivate,
  onBeforeUnmount: hooks.unmount
}));

afterEach(() => vi.unstubAllGlobals());

it('restores the cached title and ignores stale visibility events across detail navigation', async () => {
  setActivePinia(createPinia());
  const store = useNavTitleStore();
  const report: Array<(ratio: number) => void> = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
      constructor(callback: IntersectionObserverCallback) {
        report.push((intersectionRatio) =>
          callback(
            [{ intersectionRatio } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver
          )
        );
      }
    }
  );
  const title = ref('search');
  useScrollTitle(title, ref({} as HTMLElement));
  hooks.mount.mock.calls[0][0]();
  hooks.activate.mock.calls[0][0]();
  expect(report).toHaveLength(1);
  report[0](0.3);
  expect(store.isVisible).toBe(true);
  hooks.deactivate.mock.calls[0][0]();
  store.setTitle('album');
  title.value = 'updated search';
  await nextTick();
  report[0](0);
  expect(store.title).toBe('album');
  expect(store.isVisible).toBe(false);
  hooks.activate.mock.calls[0][0]();
  expect(store.title).toBe('updated search');
  report[0](0);
  expect(store.isVisible).toBe(false);
  report[1](0);
  expect(store.isVisible).toBe(true);
  report[1](1);
  expect(store.isVisible).toBe(false);
  hooks.unmount.mock.calls[0][0]();
  expect(store.title).toBe('');
});
