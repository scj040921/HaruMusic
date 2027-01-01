import { onActivated, onBeforeUnmount, onDeactivated, onMounted, type Ref, unref, watch } from 'vue';

import { useNavTitleStore } from '@/store/modules/navTitle';

/**
 * 页面标题滚动监听 hook
 *
 * 当 titleEl 元素滚出视口时，在 SearchBar 中显示标题。
 * 滚回视口后自动隐藏 SearchBar 中的标题。
 *
 * @param title  标题文本（字符串或 Ref<string>）
 * @param titleEl  需要被监听的标题 DOM 元素（通常是页面 h1/h2）
 *
 * @example
 * // 在页面组件中：
 * const titleRef = ref<HTMLElement | null>(null);
 * useScrollTitle('歌单名称', titleRef);
 * // 或响应式标题：
 * useScrollTitle(computed(() => playlist.value?.name ?? ''), titleRef);
 */
export function useScrollTitle(title: string | Ref<string>, titleEl: Ref<HTMLElement | null>) {
  const store = useNavTitleStore();
  let observer: IntersectionObserver | null = null;

  let active = false;

  const observeTitle = () => {
    observer?.disconnect();
    observer = null;
    if (!active) return;
    store.setVisible(false);
    const el = titleEl.value;
    if (!el) return;
    observer = new IntersectionObserver(
      ([entry], source) => {
        // Cached pages can still deliver a queued entry after navigation.
        if (active && source === observer) store.setVisible(entry.intersectionRatio < 0.55);
      },
      { threshold: 0.55, rootMargin: '-56px 0px 0px 0px' }
    );
    observer.observe(el);
  };

  const activate = () => {
    if (active) return;
    active = true;
    store.setTitle(unref(title));
    observeTitle();
  };
  const deactivate = () => {
    if (!active) return;
    active = false;
    observer?.disconnect();
    observer = null;
    store.clear();
  };

  watch(() => unref(title), (value) => {
    if (active) store.setTitle(value);
  });
  watch(titleEl, observeTitle);
  onMounted(activate);
  onActivated(activate);
  onDeactivated(deactivate);
  onBeforeUnmount(deactivate);
}
