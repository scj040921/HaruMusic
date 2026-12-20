<template>
  <div
    class="mobile-header"
    :class="{ 'safe-area-top': hasSafeArea, 'android-hig-header': isAndroidApp }"
  >
    <!-- 左侧区域 -->
    <div class="header-left" :class="{ 'has-back': showBack }">
      <miuix-icon-button v-if="showBack" class="header-btn" aria-label="返回" @click="goBack">
        <i class="ri-arrow-left-s-line"></i>
      </miuix-icon-button>
      <div v-else class="header-logo">
        <span class="logo-text">HaruMusic</span>
      </div>
    </div>

    <!-- 中间标题 -->
    <div class="header-title">
      <span v-if="title && !(isAndroidApp && route.path === '/set')">{{ t(title) }}</span>
    </div>

    <!-- 右侧区域 -->
    <div class="header-right">
      <miuix-icon-button
        v-if="!isAndroidApp || !isSearchPage"
        class="header-btn"
        :aria-label="t('comp.search')"
        @click="openSearch"
      >
        <i class="ri-search-line"></i>
      </miuix-icon-button>
      <miuix-icon-button
        v-if="isAndroidApp && route.path !== '/downloads'"
        class="header-btn"
        aria-label="下载管理"
        @click="router.push('/downloads')"
      >
        <i class="ri-download-line" />
      </miuix-icon-button>
      <miuix-icon-button
        v-if="!isAndroidApp || route.path !== '/set'"
        class="header-btn"
        :aria-label="t('comp.settings')"
        @click="openSettings"
      >
        <i class="ri-settings-3-line"></i>
      </miuix-icon-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { MiuixIconButton } from 'miuix-vue';
import { computed, inject } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

import { isAndroidApp } from '@/utils';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

// 注入是否有安全区域
const hasSafeArea = inject('hasSafeArea', false);

// 是否显示返回按钮
const showBack = computed(() => {
  return route.meta.back === true;
});

// 页面标题
const title = computed(() => {
  return (route.meta.title as string) || '';
});
const isSearchPage = computed(() =>
  ['/mobile-search', '/mobile-search-result'].includes(route.path)
);

// 返回上一页
const goBack = () => {
  if (isAndroidApp && !router.options.history.state.back) {
    void router.replace('/');
  } else {
    router.back();
  }
};

// 打开搜索
const openSearch = () => {
  router.push('/mobile-search');
};

const openSettings = () => {
  router.push('/set');
};
</script>

<style lang="scss" scoped>
.mobile-header {
  @apply flex items-center justify-between px-4 py-3;
  @apply bg-light dark:bg-black;
  @apply border-b border-gray-100 dark:border-gray-800;
  min-height: 56px;

  &.safe-area-top {
    padding-top: calc(var(--safe-area-inset-top, 0px) + 16px);
  }
}

.header-left {
  @apply flex items-center;
  min-width: 80px;
}

.header-logo {
  @apply flex items-center;

  .logo-text {
    @apply text-lg font-bold text-green-500;
  }
}

.header-title {
  @apply min-w-0 flex-1 text-center truncate px-1;

  span {
    @apply text-base font-medium text-gray-900 dark:text-white;
  }
}

.header-right {
  @apply flex flex-none items-center;
  gap: 10px;
  justify-content: flex-end;
}

.header-btn {
  @apply w-11 h-11 rounded-full text-xl text-gray-600 dark:text-gray-300;
}
</style>
