<template>
  <div
    id="layout-main"
    class="mobile-layout mobile"
    :style="{
      '--haru-settle': motion.settle,
      '--haru-expand': motion.expand,
      '--haru-close': motion.close
    }"
    :class="{
      'has-safe-area': isPhone,
      'android-liquidglass': isAndroidApp,
      'player-expanded': playerStore.musicFull,
      'header-collapsed': headerHidden
    }"
  >
    <top-edge-blur
      v-if="isAndroidApp"
      class="mobile-top-edge"
      :class="{ 'is-clear': !pageScrolled, 'is-compact': headerHidden }"
    />
    <mobile-header
      v-if="isAndroidApp || !playerStore.musicFull"
      :class="{
        'is-content-scrolled': headerHidden,
        'large-title-visible': isAndroidApp && route.path === '/album' && !pageScrolled
      }"
      :inert="headerHidden || playerStore.musicFull || undefined"
      :aria-hidden="headerHidden ? 'true' : undefined"
      @focusin="headerFocused = true"
      @focusout="onHeaderFocusOut"
    />

    <!-- 主内容区域 -->
    <div
      ref="contentRef"
      :inert="(isAndroidApp && playerStore.musicFull) || undefined"
      class="mobile-content"
      :class="{ 'has-bottom-menu': shouldShowBottomMenu, 'has-player': isPlay }"
    >
      <router-view v-slot="{ Component }" class="mobile-page">
        <keep-alive :include="keepAliveInclude">
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </div>

    <!-- 底部播放条 -->
    <mobile-play-bar v-if="isPlay" />

    <!-- 底部导航菜单 -->
    <nav
      v-if="shouldShowBottomMenu"
      :inert="playerStore.musicFull || undefined"
      class="mobile-bottom-menu"
      aria-label="HaruMusic"
    >
      <glass-lens v-if="isAndroidApp" />
      <app-menu class="mobile-menu" :menus="menuStore.menus" />
    </nav>
    <!-- 其他弹窗/抽屉 -->
    <playlist-drawer v-model="showPlaylistDrawer" :song-id="currentSongId" />
    <playing-list-drawer />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  watch
} from 'vue';
import { useRoute } from 'vue-router';

import GlassLens from '@/components/common/GlassLens.vue';
import TopEdgeBlur from '@/components/common/TopEdgeBlur.vue';
import { useArtworkMotion } from '@/hooks/useArtworkMotion';
import homeRouter from '@/router/home';
import otherRouter from '@/router/other';
import { registerOverlay } from '@/services/overlayStack';
import { pendingPlayback } from '@/services/playbackRequestManager';
import { useMenuStore } from '@/store/modules/menu';
import { usePlayerStore } from '@/store/modules/player';
import { isAndroidApp } from '@/utils';
import { motion } from '@/utils/liquidSpring';

import AppMenu from './components/AppMenu.vue';
import MobileHeader from './components/MobileHeader.vue';
const MobilePlayBar = defineAsyncComponent(() => import('@/components/player/MobilePlayBar.vue'));
const PlayingListDrawer = defineAsyncComponent(
  () => import('@/components/player/PlayingListDrawer.vue')
);
const PlaylistDrawer = defineAsyncComponent(() => import('@/components/common/PlaylistDrawer.vue'));

const props = defineProps<{
  isPhone: boolean;
}>();

const route = useRoute();
const playerStore = usePlayerStore();
const hasSharedArtwork = isAndroidApp ? useArtworkMotion() : undefined;
let origin: { x: number; y: number; at: number } | undefined;
function rememberOrigin(event: PointerEvent) {
  if (event.isPrimary) origin = { x: event.clientX, y: event.clientY, at: performance.now() };
}
const menuStore = useMenuStore();
const contentRef = ref<HTMLElement | null>(null);
const headerHidden = ref(false);
const pageScrolled = ref(false);
const headerFocused = ref(false);
let pageObserver: MutationObserver | undefined;
let scrollHost: HTMLElement | null = null;
let scrollBody: Element | null = null;
let scrollAnchor = 0;
let pageReveal: Animation | undefined;
// Pin to the final safe inset once. Only the visible displacement animates.
// Measure both positions because tabs can still be below the sticky threshold.
let tabMotion: Animation | undefined;
const reduceMotion = () =>
  document.documentElement.hasAttribute('data-reduce-motion') ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;
watch(headerHidden, async (_, __, cleanup) => {
  const tabs = scrollHost?.querySelector<HTMLElement>('.sticky-tabs');
  if (!tabs) return;
  const top = tabs.getBoundingClientRect().top;
  tabMotion?.cancel();
  if (reduceMotion()) return;
  let stale = false;
  cleanup(() => {
    stale = true;
  });
  await nextTick();
  if (stale || !tabs.isConnected) return;
  const delta = top - tabs.getBoundingClientRect().top;
  if (Math.abs(delta) < 1) return;
  tabMotion = tabs.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'none' }], {
    duration: 380,
    easing: motion.expand
  });
});
const onHeaderFocusOut = (event: FocusEvent) => {
  const header = event.currentTarget as HTMLElement;
  headerFocused.value = event.relatedTarget instanceof Node && header.contains(event.relatedTarget);
};
const handlePageScroll = () => {
  if (!scrollHost) return;
  const top = Math.max(0, scrollHost.scrollTop);
  pageScrolled.value = top > 0;
  if (top <= 8 || headerFocused.value) {
    headerHidden.value = false;
    scrollAnchor = top;
  } else if (headerHidden.value) {
    scrollAnchor = Math.max(scrollAnchor, top);
    if (scrollAnchor - top >= 16) {
      headerHidden.value = false;
      scrollAnchor = top;
    }
  } else {
    scrollAnchor = Math.min(scrollAnchor, top);
    if (top - scrollAnchor >= 16) {
      headerHidden.value = true;
      scrollAnchor = top;
    }
  }
};
// Keep the scroll viewport edge-to-edge. Insets belong to scrollable content,
// never an opaque reserved band outside it. This also covers nested Naive scrollbars.
const bindPageScroll = () => {
  if (!isAndroidApp || !contentRef.value) return;
  const content = contentRef.value;
  const host =
    content.querySelector<HTMLElement>(
      '.mobile-page .n-scrollbar-container, .mobile-page.n-scrollbar .n-scrollbar-container'
    ) || content;
  const body = host.firstElementChild;
  if (host === scrollHost && body === scrollBody) return;
  scrollHost?.removeEventListener('scroll', handlePageScroll);
  scrollHost?.classList.remove('mobile-edge-scroll');
  scrollBody?.classList.remove('mobile-edge-body');
  scrollHost = host;
  scrollBody = body;
  scrollAnchor = 0;
  content.classList.toggle('owns-page-scroll', host === content);
  host.classList.add('mobile-edge-scroll');
  body?.classList.add('mobile-edge-body');
  host.addEventListener('scroll', handlePageScroll, { passive: true });
  handlePageScroll();
};
watch(
  () => route.path,
  async () => {
    headerHidden.value = false;
    headerFocused.value = false;
    scrollAnchor = scrollHost?.scrollTop ?? 0;
    await nextTick();
    bindPageScroll();
    if (!isAndroidApp) return;
    pageReveal?.cancel();
    if (hasSharedArtwork?.() || reduceMotion()) return;
    // A page without matching artwork settles around the triggering control.
    const anchor =
      origin && performance.now() - origin.at < 850 ? `${origin.x}px ${origin.y}px` : '50% 50%';
    origin = undefined;
    pageReveal = contentRef.value?.animate?.(
      [
        { transformOrigin: anchor, transform: 'scale(.968)' },
        { transformOrigin: anchor, transform: 'scale(1)' }
      ],
      { duration: 380, easing: motion.settle }
    );
  }
);
watch(
  () => playerStore.musicFull,
  () => {
    headerFocused.value = false;
  }
);
onMounted(() => {
  if (isAndroidApp) document.addEventListener('pointerdown', rememberOrigin, true);
  bindPageScroll();
  pageObserver = new MutationObserver(bindPageScroll);
  if (contentRef.value) pageObserver.observe(contentRef.value, { childList: true, subtree: true });
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', rememberOrigin, true);
  pageReveal?.cancel();
  tabMotion?.cancel();
  pageObserver?.disconnect();
  scrollHost?.removeEventListener('scroll', handlePageScroll);
});

// 提供是否有安全区域
provide('hasSafeArea', props.isPhone);

// 是否有播放的歌曲
const isPlay = computed(() => !!playerStore.playMusic?.id || !!pendingPlayback.value);

// 是否显示底部菜单
const shouldShowBottomMenu = computed(() => {
  const menuPaths = menuStore.menus.map((item: any) => item.path);
  return menuPaths.includes(route.path) && (isAndroidApp || !playerStore.musicFull);
});

// 提供给 MobilePlayBar 使用，用于调整播放栏位置
provide('shouldShowMobileMenu', shouldShowBottomMenu);

// Keep-alive 配置
const keepAliveInclude = computed(() => {
  const allRoutes = [...homeRouter, ...otherRouter];
  return allRoutes
    .filter((item) => item.meta?.keepAlive)
    .map((item) =>
      typeof item.name === 'string' ? item.name.charAt(0).toUpperCase() + item.name.slice(1) : ''
    )
    .filter(Boolean);
});

// 歌单抽屉
const showPlaylistDrawer = ref(false);
watch(showPlaylistDrawer, (visible, _, cleanup) => {
  if (!visible || !isAndroidApp) return;
  const entry = registerOverlay(
    () => {
      showPlaylistDrawer.value = false;
    },
    () => document.querySelector('.playlist-editor-drawer')
  );
  cleanup(entry.remove);
});
const currentSongId = ref<number | undefined>();

// 提供打开歌单抽屉的方法
const openPlaylistDrawer = (songId: number, isOpen: boolean = true) => {
  currentSongId.value = songId;
  showPlaylistDrawer.value = isOpen;
  playerStore.setMusicFull(false);
  playerStore.setPlayListDrawerVisible(!isOpen);
};

provide('openPlaylistDrawer', openPlaylistDrawer);
</script>

<style lang="scss" scoped>
.mobile-layout {
  @apply w-screen h-screen flex flex-col;
  @apply bg-light dark:bg-black;
  @apply overflow-hidden;
  position: relative;
}

.mobile-content {
  @apply flex-1 overflow-auto;

  // // 只有底部菜单
  // &.has-bottom-menu:not(.has-player) {
  //   padding-bottom: calc(60px + var(--safe-area-inset-bottom, 0px));
  // }

  // // 只有播放栏
  // &.has-player:not(.has-bottom-menu) {
  //   padding-bottom: calc(70px + var(--safe-area-inset-bottom, 0px));
  // }
}

.mobile-page {
  @apply h-full;
}

.mobile-header.large-title-visible :deep(.header-title) {
  visibility: hidden;
}

.mobile-top-edge {
  z-index: 11999;
  transform-origin: top;
  height: calc(100px + var(--safe-area-inset-top, 0px));
}
.android-liquidglass {
  --tabs-top: calc(var(--safe-area-inset-top, 0px) + 64px);
  &.header-collapsed {
    --tabs-top: var(--safe-area-inset-top, 0px);
  }
  &:has(.sticky-tab-page) .mobile-top-edge {
    // The mask's bottom follows the tabs without resizing its blurred surface.
    height: calc(var(--safe-area-inset-top, 0px) + 64px);
    background: color-mix(in srgb, var(--canvas) 65%, transparent);
    &:not(.is-clear) :deep(.edge-strong) {
      mask-image: none;
    }
    &.is-clear {
      background: transparent;
    }
    transform: translateY(0);
    &.is-compact {
      transform: translateY(-64px);
    }
  }
}
html[data-reduce-motion] .android-liquidglass .mobile-top-edge {
  transition: none !important;
}
.mobile-top-edge.is-compact {
  transform: scaleY(0.38);
}
@media (prefers-reduced-motion: no-preference) {
  html:not([data-reduce-motion]) .mobile-top-edge {
    transition: transform 380ms var(--haru-expand);
  }
}
.android-liquidglass:has(.android-back-destination) .mobile-top-edge {
  visibility: hidden;
}

// Android uses separate floating surfaces for the mini player and tab bar.
.mobile-bottom-menu {
  @apply bg-light dark:bg-black;
  @apply border-t border-gray-200 dark:border-gray-800;
}

.mobile-menu {
  @apply w-full;
}

.android-liquidglass .mobile-content.has-bottom-menu {
  scroll-padding-bottom: calc(var(--safe-area-inset-bottom, 0px) + 88px);
}

.android-liquidglass .mobile-content.has-bottom-menu.has-player {
  scroll-padding-bottom: calc(var(--safe-area-inset-bottom, 0px) + 156px);
}

.android-liquidglass .mobile-content.has-player:not(.has-bottom-menu) {
  scroll-padding-bottom: calc(var(--safe-area-inset-bottom, 0px) + 80px);
}

.android-liquidglass .mobile-menu :deep(.app-menu) {
  width: 100%;
  max-width: 100%;
  padding: 0;
  background: transparent !important;
  border: 0;
}

.android-liquidglass .mobile-menu :deep(.app-menu-list) {
  padding: 0 8px !important;
}

.android-liquidglass .mobile-menu :deep(.app-menu-item-link),
.android-liquidglass .mobile-menu :deep(.app-menu-item-link.is-active) {
  background: transparent !important;
  box-shadow: none !important;
}
</style>
