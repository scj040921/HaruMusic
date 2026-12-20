<template>
  <miuix-tab-row
    class="segmented-tabs"
    role="tablist"
    contour
    :tabs="options.map((item) => item.label)"
    :model-value="
      Math.max(
        0,
        options.findIndex((item) => item.value === modelValue)
      )
    "
    @update:model-value="emit('update:modelValue', options[$event].value)"
    @keydown="navigate"
  />
</template>

<script setup lang="ts" generic="T extends string | number">
import { MiuixTabRow } from 'miuix-vue';

defineProps<{ options: { label: string; value: T }[]; modelValue: T }>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();

function navigate(event: KeyboardEvent) {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const tabs = Array.from(
    (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role=tab]')
  );
  const index = tabs.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  const next = {
    ArrowRight: (index + 1) % tabs.length,
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1
  };
  if (!Object.hasOwn(next, event.key)) return;
  event.preventDefault();
  const tab = tabs[next[event.key as keyof typeof next]];
  tab.focus({ preventScroll: true });
  tab.click();
}
</script>

<style scoped>
.segmented-tabs {
  --m-color-surface: color-mix(in srgb, var(--text-primary) 7%, var(--canvas));
  --m-color-surface-container: color-mix(in srgb, var(--canvas) 87%, white);
  --m-color-on-surface-variant-summary: color-mix(in srgb, var(--text-primary) 78%, var(--canvas));
  height: 48px !important;
  flex: none;
}
.segmented-tabs :deep(.m-tab-row__scroll),
.segmented-tabs :deep(.m-tab-row__indicator),
.segmented-tabs :deep(.m-tab-row__item) {
  border-radius: 999px !important;
  corner-shape: round;
}
.segmented-tabs :deep(.m-tab-row__indicator) {
  box-shadow:
    0 1px 5px #00000014,
    0 0 0 1px #00000004;
}
.segmented-tabs :deep(.m-tab-row__item) {
  outline-offset: -2px;
}
.segmented-tabs :deep(.m-tab-row__item--selected) {
  color: color-mix(in srgb, var(--accent) 76%, var(--text-primary));
}
@media (hover: hover) {
  .segmented-tabs :deep(.m-tab-row__item:hover) {
    background: color-mix(in srgb, var(--text-primary) 5%, transparent);
  }
}
@media (pointer: coarse) {
  .segmented-tabs {
    height: 54px !important;
  }
}
html:not([data-reduce-motion]) .segmented-tabs :deep(.m-tab-row__label) {
  transition:
    scale 240ms ease-out,
    color 150ms ease;
}
html:not([data-reduce-motion]) .segmented-tabs :deep(button:active .m-tab-row__label) {
  scale: 0.94;
  transition-duration: 75ms;
}
html[data-reduce-motion] .segmented-tabs :deep(.m-tab-row__indicator) {
  display: none;
}
html[data-reduce-motion] .segmented-tabs :deep(.m-tab-row__item--selected) {
  background: var(--m-color-surface-container);
}
</style>
