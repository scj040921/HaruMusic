<template>
  <Teleport to="body">
    <Transition name="miuix-popup">
      <div
        v-if="show"
        class="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-sm"
        @click.self="show = false"
      >
        <div
          ref="dialog"
          role="dialog"
          tabindex="-1"
          aria-modal="true"
          :aria-label="t('comp.titleBar.closeApp')"
          class="miuix-dialog relative w-[400px] max-w-[94vw] overflow-hidden rounded-3xl bg-white p-6 shadow-2xl dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800"
        >
          <!-- Close Icon -->
          <miuix-icon-button class="dismiss" aria-label="关闭" @click="show = false">
            <i class="ri-close-line text-xl leading-none"></i>
          </miuix-icon-button>

          <h3 class="text-lg font-bold leading-6 text-neutral-900 dark:text-white mb-2">
            {{ t('comp.titleBar.closeApp') }}
          </h3>
          <div class="mt-2">
            <p class="text-sm text-neutral-500 dark:text-neutral-400">
              {{ t('comp.titleBar.closeTitle') }}
            </p>
          </div>

          <div class="mt-5 flex justify-between items-center gap-4">
            <span>{{ t('comp.titleBar.rememberChoice') }}</span>
            <miuix-switch
              :aria-label="t('comp.titleBar.rememberChoice')"
              v-model="rememberChoice"
            />
          </div>
          <div class="mt-6 flex flex-wrap justify-end gap-2">
            <miuix-button @click="show = false">
              {{ t('common.cancel') }}
            </miuix-button>
            <miuix-button @click="choose('close')">
              {{ t('comp.titleBar.exitApp') }}
            </miuix-button>
            <miuix-button type="primary" @click="choose('minimize')">
              {{ t('comp.titleBar.minimizeToTray') }}
            </miuix-button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { MiuixButton, MiuixIconButton, MiuixSwitch } from 'miuix-vue';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { useOverlayDialog } from '@/hooks/useOverlayDialog';

type CloseAction = 'minimize' | 'close';

const { t } = useI18n();

// 关闭确认弹窗（标题栏与展开歌词视图共用，#492），只负责交互，不关心窗口控制细节
const show = defineModel<boolean>('show', { default: false });
const rememberChoice = defineModel<boolean>('rememberChoice', { default: false });

const emit = defineEmits<{ action: [action: CloseAction] }>();

const choose = (action: CloseAction) => {
  show.value = false;
  emit('action', action);
};
const dialog = ref<HTMLElement | null>(null);
useOverlayDialog(
  () => show.value,
  dialog,
  () => {
    show.value = false;
  }
);
</script>
<style scoped>
.dismiss {
  border-radius: 50%;
  corner-shape: round;
  position: absolute;
  right: 14px;
  top: 14px;
  background: var(--surface-secondary);
}
</style>
