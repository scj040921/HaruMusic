<template>
  <miuix-switch
    v-if="isAndroidApp"
    class="settings-miuix-switch"
    :model-value="value"
    :disabled="disabled"
    @update:model-value="$emit('update:value', $event)"
  />
  <n-switch
    v-else
    :value="value"
    :disabled="disabled"
    @update:value="$emit('update:value', $event)"
  >
    <template v-if="$slots.checked" #checked><slot name="checked" /></template>
    <template v-if="$slots.unchecked" #unchecked><slot name="unchecked" /></template>
  </n-switch>
</template>

<script setup lang="ts">
import 'miuix-vue/style.css';

import { MiuixSwitch } from 'miuix-vue';

import { isAndroidApp } from '@/utils';

defineProps<{ value?: boolean; disabled?: boolean }>();
defineEmits<{ 'update:value': [value: boolean] }>();
</script>

<style scoped>
.settings-miuix-switch {
  --m-color-primary: var(--accent, #fa2d48);
  --m-color-secondary: var(--divider, #d9d9de);
  flex-shrink: 0;
}
</style>
