<template>
  <span
    v-if="($slots.checked || $slots.unchecked) && !isAndroidApp"
    class="switch-label"
    aria-hidden="true"
  >
    <slot v-if="value" name="checked" />
    <slot v-else name="unchecked" />
  </span>
  <miuix-switch
    v-bind="$attrs"
    :tabindex="disabled ? -1 : 0"
    :model-value="value"
    :disabled="disabled"
    @update:model-value="$emit('update:value', $event)"
  />
</template>

<script setup lang="ts">
import { MiuixSwitch } from 'miuix-vue';

import { isAndroidApp } from '@/utils';

defineOptions({ inheritAttrs: false });
defineProps<{ value?: boolean; disabled?: boolean }>();
defineEmits<{ 'update:value': [value: boolean] }>();
</script>
<style scoped>
.switch-label {
  color: var(--text-secondary);
  font-size: 13px;
}
</style>
