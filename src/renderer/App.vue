<template>
  <div
    class="app-container h-full w-full"
    :class="{ mobile: isMobile, noElectron: !isElectron, 'android-native': isAndroidApp }"
  >
    <n-config-provider :theme="theme === 'dark' ? darkTheme : lightTheme">
      <n-dialog-provider>
        <n-message-provider>
          <router-view></router-view>
          <disclaimer-modal></disclaimer-modal>
          <mobile-update-modal v-if="isAndroidApp"></mobile-update-modal>
          <playback-issue v-if="isAndroidApp && $route.name !== 'musicList'" floating />
          <startup-intro v-if="isAndroidApp" />
        </n-message-provider>
      </n-dialog-provider>
    </n-config-provider>
  </div>
</template>

<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core';
import { cloneDeep } from 'lodash';
import { darkTheme, lightTheme } from 'naive-ui';
import { computed, nextTick, onMounted, onUnmounted, provide, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import DisclaimerModal from '@/components/common/DisclaimerModal.vue';
import MobileUpdateModal from '@/components/common/MobileUpdateModal.vue';
import StartupIntro from '@/components/common/StartupIntro.vue';
import PlaybackIssue from '@/components/player/PlaybackIssue.vue';
import { usePlayerStore } from '@/store/modules/player';
import { usePlayerCoreStore } from '@/store/modules/playerCore';
import { useSettingsStore } from '@/store/modules/settings';
import { useUserStore } from '@/store/modules/user';
import { isAndroidApp, isElectron, isLyricWindow } from '@/utils';
import { checkLoginStatus } from '@/utils/auth';

import { initAudioListeners, initMusicHook } from './hooks/MusicHook';
import { useAndroidBack } from './hooks/useAndroidBack';
import { useGlassPress } from './hooks/useGlassPress';
import { androidMedia, audioService } from './services/audioService';
import { isMobile } from './utils';
import { useAppShortcuts } from './utils/appShortcuts';

const { locale } = useI18n();
const settingsStore = useSettingsStore();
const playerStore = usePlayerStore();
const playerCoreStore = usePlayerCoreStore();
const userStore = useUserStore();
const router = useRouter();
if (isAndroidApp) {
  useAndroidBack();
  useGlassPress();
}
let stopNativeStatusBarWatch: (() => void) | null = null;

// 监听语言变化
watch(
  () => settingsStore.setData.language,
  (newLanguage) => {
    if (newLanguage && newLanguage !== locale.value) {
      locale.value = newLanguage;
    }
  },
  { immediate: true }
);

const theme = computed(() => {
  return settingsStore.theme;
});

// 监听字体变化并应用
watch(
  () => [settingsStore.setData.fontFamily, settingsStore.setData.fontScope],
  ([newFont, fontScope]) => {
    const appElement = document.body;
    if (newFont && fontScope === 'global') {
      appElement.style.fontFamily = newFont;
    } else {
      appElement.style.fontFamily = '';
    }
  }
);

const handleSetLanguage = (value: string) => {
  console.log('应用语言变更:', value);
  if (value) {
    locale.value = value;
  }
};

if (!isLyricWindow.value) {
  settingsStore.initializeSettings();
  settingsStore.initializeTheme();
  settingsStore.initializeSystemFonts();

  // 初始化登录状态 - 从 localStorage 恢复用户信息和登录类型
  const loginInfo = checkLoginStatus();
  if (loginInfo.isLoggedIn) {
    if (loginInfo.user && !userStore.user) {
      userStore.setUser(loginInfo.user);
    }
    if (loginInfo.loginType && !userStore.loginType) {
      userStore.setLoginType(loginInfo.loginType);
    }
  }
}

handleSetLanguage(settingsStore.setData.language);

const systemReducesMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
watch(
  () => systemReducesMotion.value || settingsStore.setData.noAnimate === true,
  (reduce) => document.documentElement.toggleAttribute('data-reduce-motion', reduce),
  { immediate: true }
);

const systemReducesTransparency = useMediaQuery('(prefers-reduced-transparency: reduce)');
const reduceTransparency = computed(
  () => systemReducesTransparency.value || settingsStore.setData.reduceTransparency === true
);
provide('reduceTransparency', reduceTransparency);
watch(
  reduceTransparency,
  (reduce) => document.documentElement.toggleAttribute('data-reduce-transparency', reduce),
  { immediate: true }
);

// 监听迷你模式状态
if (isElectron) {
  window.api.onLanguageChanged(handleSetLanguage);
  window.electron.ipcRenderer.on('mini-mode', (_, value) => {
    settingsStore.setMiniMode(value);
    // 切换迷你/主界面时复位全屏播放页状态：
    // musicFull 残留为 true 会让返回主界面后第一次点击歌曲信息被"取反"关闭，
    // 表现为全屏页打不开（#242）
    playerStore.setMusicFull(false);
    if (value) {
      // 存储当前路由
      localStorage.setItem('currentRoute', router.currentRoute.value.path);
      router.push('/mini');
    } else {
      // 清理迷你模式下设置的 body 样式
      document.body.style.height = '';
      document.body.style.overflow = '';
      // 恢复当前路由
      const currentRoute = localStorage.getItem('currentRoute');
      if (currentRoute) {
        router.push(currentRoute);
        localStorage.removeItem('currentRoute');
      } else {
        router.push('/');
      }
    }
  });
}

// 使用应用内快捷键
useAppShortcuts();

const handleOffline = () => {
  const target = isAndroidApp ? '/device-music' : '/local-music';
  if (router.currentRoute.value.path !== target) void router.push(target);
};

onMounted(async () => {
  if (isAndroidApp) {
    try {
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setOverlaysWebView({ overlay: true });

      // The native bridge sets both icon modes in one UI-thread call. Only
      // use the status-bar plugin as a fallback on older installations.
      stopNativeStatusBarWatch = watch(
        () => theme.value === 'dark' || playerStore.musicFull,
        async (dark, _, cleanup) => {
          let stale = false;
          cleanup(() => {
            stale = true;
          });
          try {
            if (androidMedia) {
              await androidMedia.setSystemBars({ dark });
              return;
            }
          } catch {
            /* Older native bridge. */
          }
          if (!stale)
            await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(
              console.warn
            );
        },
        { immediate: true }
      );
    } catch (error) {
      console.warn('[Android] Native shell initialization failed:', error);
    }
  }

  playerStore.setIsPlay(false);
  if (isLyricWindow.value) {
    return;
  }

  // 检查网络状态，离线时自动跳转到本地音乐页面
  if (!navigator.onLine) handleOffline();

  // 监听网络状态变化，断网时跳转到本地音乐页面
  window.addEventListener('offline', handleOffline);

  // 初始化 MusicHook，注入 playerStore
  initMusicHook(playerStore);
  // 设置 URL 过期自动续播处理器
  const { setupUrlExpiredHandler } = await import('@/services/playbackController');
  setupUrlExpiredHandler();
  // 初始化播放状态
  await playerStore.initializePlayState();

  // 初始化音频设备变化监听器
  playerCoreStore.initAudioDeviceListener();

  // 音源体系统一迁移（幂等：LX 脚本入库、旧 key remap、初始化用户排序）
  // 插件沙箱按需懒加载，无需启动预热
  try {
    const { migrateLegacyMusicSources } = await import('@/services/musicSource/migration');
    migrateLegacyMusicSources();
  } catch (error) {
    console.error('[App] 音源迁移失败:', error);
  }

  // 如果有正在播放的音乐，则初始化音频监听器
  if (playerStore.playMusic && playerStore.playMusic.id) {
    // 使用 nextTick 确保 DOM 更新后再初始化
    await nextTick();
    initAudioListeners();
    if (isElectron) {
      window.api.sendSong(cloneDeep(playerStore.playMusic));
    }
  }

  audioService.releaseOperationLock();

  // 启动后自动刷新本地音乐库：先用缓存立即出内容，再在后台增量扫描，
  // 使新增/已删除的本地歌曲不必手动点刷新就能同步
  if (isElectron) {
    const { useLocalMusicStore } = await import('@/store/modules/localMusic');
    const localMusicStore = useLocalMusicStore();
    await localMusicStore.loadFromCache();
    localMusicStore.scanFolders().catch((error) => {
      console.error('[App] 启动时自动扫描本地音乐失败:', error);
    });
  }
});

onUnmounted(() => {
  window.removeEventListener('offline', handleOffline);
  stopNativeStatusBarWatch?.();
});
</script>

<style lang="scss" scoped>
.app-container {
  user-select: none;
}

.mobile {
  .text-base {
    font-size: 14px !important;
  }
}

.html:has(.mobile) {
  font-size: 14px;
}
</style>
