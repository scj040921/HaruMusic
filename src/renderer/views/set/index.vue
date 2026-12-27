<template>
  <div
    class="liquid-settings-page h-full w-full bg-white dark:bg-black transition-colors duration-500 flex flex-col"
  >
    <n-scrollbar ref="settingsScroll" class="flex-1">
      <div
        class="liquid-settings-nav flex-shrink-0 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-black z-10 page-padding pt-6 pb-2"
      >
        <h1 class="text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white mb-6">
          {{ t('common.settings') }}
        </h1>

        <top-edge-blur v-if="isElectron && !settingsStore.isMobile" class="sticky-edge" />
        <segmented-tabs
          class="settings-sections"
          :aria-label="t('common.settings')"
          :options="navSections"
          :model-value="currentSection"
          @update:model-value="changeSection"
        />
      </div>

      <div class="settings-content w-full pb-32 pt-6 page-padding">
        <div v-show="currentSection === 'basic'" class="animate-fade-in">
          <basic-tab />
        </div>

        <div v-show="currentSection === 'playback'" class="animate-fade-in">
          <playback-tab />
        </div>

        <div v-show="currentSection === 'application'" class="animate-fade-in">
          <application-tab />
        </div>

        <div v-show="currentSection === 'network'" class="animate-fade-in">
          <network-tab />
        </div>

        <div v-show="currentSection === 'system'" class="animate-fade-in">
          <system-tab />
        </div>

        <div v-show="currentSection === 'about'" class="animate-fade-in">
          <about-tab />
        </div>

        <div class="h-20"></div>
        <play-bottom />
      </div>
    </n-scrollbar>
  </div>
</template>

<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core';
import { type ScrollbarInst, useDialog, useMessage } from 'naive-ui';
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import PlayBottom from '@/components/common/PlayBottom.vue';
import SegmentedTabs from '@/components/common/SegmentedTabs.vue';
import TopEdgeBlur from '@/components/common/TopEdgeBlur.vue';
import { useSettingsStore } from '@/store/modules/settings';
import { isElectron } from '@/utils';

import config from '../../../../package.json';
import { createDefaultAppUpdateState } from '../../../shared/appUpdate';
import { SETTINGS_DATA_KEY, SETTINGS_DIALOG_KEY, SETTINGS_MESSAGE_KEY } from './keys';
import AboutTab from './tabs/AboutTab.vue';
import ApplicationTab from './tabs/ApplicationTab.vue';
import BasicTab from './tabs/BasicTab.vue';
import NetworkTab from './tabs/NetworkTab.vue';
import PlaybackTab from './tabs/PlaybackTab.vue';
import SystemTab from './tabs/SystemTab.vue';

const settingsStore = useSettingsStore();
const message = useMessage();
const dialog = useDialog();
const { t } = useI18n();

// ==================== 设置数据管理 ====================
const saveSettings = useDebounceFn((data) => {
  settingsStore.setSetData(data);
}, 500);

const localSetData = ref({ ...settingsStore.setData });

const setData = computed({
  get: () => localSetData.value,
  set: (newData) => {
    localSetData.value = newData;
  }
});

watch(
  () => localSetData.value,
  (newValue) => saveSettings(newValue),
  { deep: true }
);

watch(
  () => settingsStore.setData,
  (newValue) => {
    if (JSON.stringify(localSetData.value) !== JSON.stringify(newValue)) {
      localSetData.value = { ...newValue };
    }
  },
  { deep: true, immediate: true }
);

onUnmounted(() => {
  settingsStore.setSetData(localSetData.value);
});

// ==================== Provide ====================
provide(SETTINGS_DATA_KEY, setData);
provide(SETTINGS_MESSAGE_KEY, message);
provide(SETTINGS_DIALOG_KEY, dialog);

// ==================== 导航相关 ====================
type SettingSectionConfig = {
  id: string;
  electron?: boolean;
};

const settingSections: SettingSectionConfig[] = [
  { id: 'basic' },
  { id: 'playback' },
  { id: 'application', electron: true },
  { id: 'network', electron: true },
  { id: 'system', electron: true },
  { id: 'about' }
];

const navSections = computed(() => {
  return settingSections
    .filter((section) => !section.electron || isElectron)
    .map((section) => ({
      value: section.id,
      label: t(`settings.sections.${section.id}`)
    }));
});

const currentSection = ref('basic');
const settingsScroll = ref<ScrollbarInst | null>(null);
const changeSection = (section: string) => {
  if (currentSection.value === section) return;
  currentSection.value = section;
  settingsScroll.value?.scrollTo({ top: 0, behavior: 'instant' });
};

// ==================== 初始化 ====================
onMounted(() => {
  if (isElectron && settingsStore.appUpdateState.currentVersion === '') {
    settingsStore.setAppUpdateState(createDefaultAppUpdateState(config.version));
  }
  if (setData.value.proxyConfig) {
    // proxy form init moved to NetworkTab
  }
  if (setData.value.enableRealIP === undefined) {
    setData.value = { ...setData.value, enableRealIP: false };
  }
  if (setData.value.enableDiskCache === undefined) {
    setData.value = { ...setData.value, enableDiskCache: true };
  }
  if (!setData.value.diskCacheMaxSizeMB) {
    setData.value = { ...setData.value, diskCacheMaxSizeMB: 4096 };
  }
  if (!['lru', 'fifo'].includes(setData.value.diskCacheCleanupPolicy)) {
    setData.value = { ...setData.value, diskCacheCleanupPolicy: 'lru' };
  }
});
</script>

<style scoped>
.settings-content {
  max-width: 1120px;
}
.settings-sections {
  max-width: 780px;
}
:deep(.settings-language) {
  width: 160px;
}
:deep(.n-select .n-base-selection) {
  --n-height: 38px !important;
  --n-border-radius: var(--radius-thumb) !important;
  --n-border: 1px solid transparent !important;
  --n-border-hover: 1px solid var(--accent) !important;
  --n-border-active: 1px solid var(--accent) !important;
  --n-border-focus: 1px solid var(--accent) !important;
  --n-box-shadow-active: 0 0 0 2px color-mix(in srgb, var(--accent) 16%, transparent) !important;
  --n-box-shadow-focus: var(--n-box-shadow-active) !important;
  border-radius: var(--n-border-radius);
  corner-shape: var(--corner-surface);
  overflow: hidden;
}
:global(.settings-options .n-base-select-option) {
  --n-option-text-color-active: color-mix(in srgb, var(--accent) 76%, var(--text-primary));
  --n-option-text-color-pressed: var(--n-option-text-color-active);
  --n-option-check-color: var(--accent);
  --n-option-color-active-pending: color-mix(in srgb, var(--accent) 10%, transparent);
}
@media (max-width: 767px) {
  :deep(.settings-language) {
    width: 100%;
  }
  :deep(.n-select .n-base-selection) {
    --n-height: 44px !important;
  }
}

html:not([data-reduce-motion]) .animate-fade-in {
  animation: fadeIn 210ms cubic-bezier(0.2, 0.75, 0.25, 1);
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
