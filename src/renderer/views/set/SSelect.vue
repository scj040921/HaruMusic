<template>
  <div :class="width">
    <n-select
      :disabled="disabled"
      :options="items"
      :menu-props="{ class: 'settings-options' }"
      :value="selected"
      :placeholder="placeholder"
      :aria-label="label"
      @update:value="emit('update:modelValue', options[$event].value)"
    />
  </div>
</template>

<script setup lang="ts">
import { NSelect } from 'naive-ui';
import { computed } from 'vue';

defineOptions({ name: 'SSelect' });

type OptionValue = string | number | boolean;

const props = withDefaults(
  defineProps<{
    label: string;
    modelValue?: OptionValue;
    options?: { label: string; value: OptionValue }[];
    placeholder?: string;
    disabled?: boolean;
    width?: string;
  }>(),
  {
    modelValue: undefined,
    options: () => [],
    placeholder: '',
    disabled: false,
    width: 'w-40'
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: OptionValue];
}>();

// The select accepts string and number keys. Keep boolean values intact in settings.
const items = computed(() => props.options.map(({ label }, value) => ({ label, value })));
const selected = computed(() => {
  const index = props.options.findIndex((item) => item.value === props.modelValue);
  return index === -1 ? null : index;
});
</script>
