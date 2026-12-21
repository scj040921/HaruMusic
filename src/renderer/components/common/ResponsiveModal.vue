<template>
  <Teleport to="body">
    <Transition name="miuix-popup">
      <div
        v-if="show"
        class="responsive-mask fixed inset-0 z-[1000] flex justify-center md:items-center items-end"
        @click="close"
      >
        <!-- Overlay -->
        <div class="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity"></div>

        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          class="responsive-panel miuix-dialog relative z-10 w-full bg-white dark:bg-[#1c1c1e] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
          @click.stop
        >
          <!-- Header -->
          <div
            class="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-white/5 shrink-0"
          >
            <h3 class="text-lg font-semibold text-gray-900 dark:text-white truncate">
              {{ title }}
            </h3>
            <miuix-icon-button class="shrink-0" aria-label="关闭" @click="close">
              <i class="ri-close-line text-lg"></i>
            </miuix-icon-button>
          </div>

          <!-- Body -->
          <div class="flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            <slot></slot>
          </div>

          <!-- Footer -->
          <div
            v-if="$slots.footer"
            class="px-4 py-3 border-t border-gray-100 dark:border-white/5 shrink-0 bg-gray-50/50 dark:bg-white/5 backdrop-blur-xl"
          >
            <slot name="footer"></slot>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { MiuixIconButton } from 'miuix-vue';
import { computed, ref, watch } from 'vue';

import { useOverlayDialog } from '@/hooks/useOverlayDialog';

const props = defineProps<{
  modelValue: boolean;
  title?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'close'): void;
}>();

const show = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val)
});

const panel = ref<HTMLElement | null>(null);
const close = () => {
  show.value = false;
  emit('close');
};

useOverlayDialog(() => show.value, panel, close);

watch(
  show,
  (val, _, onCleanup) => {
    if (!val) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    onCleanup(() => {
      document.body.style.overflow = previous;
    });
  },
  { immediate: true }
);
</script>

<style scoped>
html[data-android-app] .responsive-mask {
  z-index: 999999;
}
html[data-android-app] .responsive-mask > .absolute {
  backdrop-filter: none;
}
.responsive-panel {
  max-width: 720px;
  border-radius: 26px;
  corner-shape: var(--corner-surface, round);
}
.responsive-panel > div:first-child button {
  min-width: 44px;
  min-height: 44px;
  background: var(--surface-secondary);
}
.responsive-panel > div:first-child {
  padding-block: 8px;
}
@media (max-width: 767px) {
  .responsive-panel {
    max-height: min(88dvh, 760px);
    border-radius: 32px 32px 0 0;
    padding-bottom: var(--safe-area-inset-bottom, 0px);
  }
  .responsive-panel > div:last-child {
    backdrop-filter: none;
  }
}
</style>
