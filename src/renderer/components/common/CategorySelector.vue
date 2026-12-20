<template>
  <div class="border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-black z-10">
    <n-scrollbar ref="scrollbarRef" x-scrollable>
      <div
        class="flex items-center py-4 page-padding"
        style="white-space: nowrap"
        @wheel.prevent="handleWheel"
      >
        <button
          v-for="(category, index) in categories"
          :key="getItemKey(category, index)"
          type="button"
          class="category-choice"
          :class="{ active: isActive(category) }"
          :aria-pressed="isActive(category)"
          @click="handleClickCategory(category)"
        >
          {{ getItemLabel(category) }}
        </button>
      </div>
    </n-scrollbar>
  </div>
</template>

<script setup lang="ts">
import { NScrollbar } from 'naive-ui';
import { ref } from 'vue';

type Category = string | number | { [key: string]: any };

type CategorySelectorProps = {
  categories: Category[];
  modelValue: any;
  labelKey?: string;
  valueKey?: string;
  animationClass?: string;
};

const props = withDefaults(defineProps<CategorySelectorProps>(), {
  labelKey: 'label',
  valueKey: 'value',
  animationClass: 'animate__bounceIn'
});

const emit = defineEmits<{
  'update:modelValue': [value: any];
  change: [value: any];
}>();

const scrollbarRef = ref();

const getItemKey = (item: Category, index: number): string | number => {
  if (typeof item === 'object' && item !== null) {
    return item[props.valueKey] ?? item[props.labelKey] ?? index;
  }
  return item;
};

const getItemLabel = (item: Category): string => {
  if (typeof item === 'object' && item !== null) {
    return item[props.labelKey] ?? String(item);
  }
  return String(item);
};

const getItemValue = (item: Category): any => {
  if (typeof item === 'object' && item !== null) {
    return item[props.valueKey] ?? item;
  }
  return item;
};

const isActive = (item: Category): boolean => {
  const itemValue = getItemValue(item);
  return itemValue === props.modelValue;
};

const handleClickCategory = (item: Category) => {
  const value = getItemValue(item);
  if (value === props.modelValue) return;
  emit('change', value);
};

const handleWheel = (e: WheelEvent) => {
  const scrollbar = scrollbarRef.value;
  if (scrollbar) {
    const delta = e.deltaY || e.detail;
    scrollbar.scrollBy({ left: delta });
  }
};

defineExpose({
  scrollbarRef
});
</script>

<style scoped>
.category-choice {
  flex: none;
  padding: 8px 16px;
  min-height: 38px;
  margin-right: 6px;
  border-radius: 999px;
  color: color-mix(in srgb, var(--text-primary) 76%, var(--canvas));
  font-size: 14px;
  font-weight: 500;
}
@media (pointer: coarse) {
  .category-choice {
    min-height: 44px;
  }
}
@media (hover: hover) {
  .category-choice:hover {
    background: var(--surface-secondary);
  }
}
.category-choice.active {
  background: color-mix(in srgb, var(--accent) 12%, var(--canvas));
  color: color-mix(in srgb, var(--accent) 75%, var(--text-primary));
  font-weight: 650;
}
.category-choice:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
</style>
