<template>
  <Teleport to="body">
    <Transition name="miuix-popup">
      <div
        v-if="showDisclaimer"
        class="fixed inset-0 z-[999999] flex items-center justify-center bg-black/40"
      >
        <div
          role="dialog"
          aria-modal="true"
          :aria-label="t('comp.disclaimer.title')"
          class="miuix-dialog disclaimer-sheet w-full max-w-md mx-4 bg-white dark:bg-neutral-900 rounded-2xl overflow-hidden shadow-2xl"
        >
          <h2 class="text-xl font-semibold text-gray-900 dark:text-white px-7 mt-8">
            {{ t('comp.disclaimer.title') }}
          </h2>

          <div class="px-7 py-6">
            <div class="space-y-4 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              <div class="p-4 rounded-2xl bg-black/5 dark:bg-white/10">
                <div class="flex items-start gap-3">
                  <i class="ri-alert-line text-[var(--accent)] text-xl flex-shrink-0 mt-0.5"></i>
                  <p class="font-medium">
                    {{ t('comp.disclaimer.warning') }}
                  </p>
                </div>
              </div>

              <div class="space-y-3">
                <div class="flex items-start gap-3">
                  <div
                    class="w-6 h-6 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center flex-shrink-0"
                  >
                    <i class="ri-book-2-line text-sm"></i>
                  </div>
                  <p>{{ t('comp.disclaimer.item1') }}</p>
                </div>

                <div class="flex items-start gap-3">
                  <div
                    class="w-6 h-6 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center flex-shrink-0"
                  >
                    <i class="ri-time-line text-sm"></i>
                  </div>
                  <p>{{ t('comp.disclaimer.item2') }}</p>
                </div>

                <div class="flex items-start gap-3">
                  <div
                    class="w-6 h-6 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center flex-shrink-0"
                  >
                    <i class="ri-shield-check-line text-sm"></i>
                  </div>
                  <p>{{ t('comp.disclaimer.item3') }}</p>
                </div>
              </div>
            </div>
          </div>

          <div class="px-6 pb-8 space-y-3">
            <miuix-button class="w-full" type="primary" @click="handleAgree">
              <span class="flex items-center justify-center gap-2">
                <i class="ri-check-line text-lg"></i>
                {{ t('comp.disclaimer.agree') }}
              </span>
            </miuix-button>

            <miuix-button class="w-full" @click="handleDisagree">
              {{ t('comp.disclaimer.disagree') }}
            </miuix-button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { MiuixButton } from 'miuix-vue';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { isElectron, isLyricWindow } from '@/utils';

const { t } = useI18n();

const DISCLAIMER_AGREED_KEY = 'disclaimer_agreed_timestamp';

const showDisclaimer = ref(false);
const isTransitioning = ref(false);

const shouldShowDisclaimer = () => {
  return !localStorage.getItem(DISCLAIMER_AGREED_KEY);
};

const handleAgree = () => {
  if (isTransitioning.value) return;
  isTransitioning.value = true;

  localStorage.setItem(DISCLAIMER_AGREED_KEY, Date.now().toString());
  showDisclaimer.value = false;
  isTransitioning.value = false;
};

const handleDisagree = () => {
  if (isTransitioning.value) return;
  isTransitioning.value = true;

  if (isElectron) {
    window.api?.quitApp?.();
  } else {
    window.close();
  }
  isTransitioning.value = false;
};

onMounted(() => {
  if (isLyricWindow.value) return;

  if (shouldShowDisclaimer()) {
    showDisclaimer.value = true;
    return;
  }
});
</script>

<style scoped>
.disclaimer-sheet {
  max-height: calc(
    100dvh - 32px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)
  );
  overflow-y: auto;
  border: 1px solid color-mix(in srgb, var(--divider, #d9d9de) 70%, transparent);
  border-radius: var(--radius-container, 28px);
  background: color-mix(in srgb, var(--canvas, #ffffff) 94%, transparent);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.2);
}

.disclaimer-sheet button {
  min-height: 46px;
}
</style>
