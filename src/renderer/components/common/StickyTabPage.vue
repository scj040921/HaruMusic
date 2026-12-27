<template>
  <div class="sticky-tab-page h-full w-full bg-white transition-colors duration-500 dark:bg-black">
    <n-scrollbar ref="scrollbarRef" class="h-full" :size="100" @scroll="handleScroll">
      <div class="sticky-page-content w-full pb-32">
        <!-- Page Header (scrolls away) -->
        <div ref="headerRef" class="page-padding pt-6 pb-2 relative">
          <slot name="action" />
          <h1
            class="mb-2 text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl dark:text-white"
          >
            {{ title }}
          </h1>
          <p v-if="description" class="text-neutral-500 dark:text-neutral-400">
            {{ description }}
          </p>
        </div>

        <!-- Tabs (sticky on scroll) -->
        <div
          class="sticky-tabs z-10 transition-shadow duration-200"
          :class="isSticky ? 'sticky top-0 shadow-sm' : ''"
        >
          <top-edge-blur v-if="isSticky && isElectron" class="sticky-edge" />
          <category-selector
            class="tab-choices"
            :model-value="modelValue"
            :categories="categories"
            :label-key="labelKey"
            :value-key="valueKey"
            @change="(val: any) => emit('change', val)"
          />
        </div>

        <!-- Content slot -->
        <div ref="categoryContent" class="page-padding pt-4">
          <slot />
        </div>
      </div>
    </n-scrollbar>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

import CategorySelector from '@/components/common/CategorySelector.vue';
import TopEdgeBlur from '@/components/common/TopEdgeBlur.vue';
import { isAndroidApp, isElectron } from '@/utils';
import { motion } from '@/utils/liquidSpring';

type Category = string | number | { [key: string]: any };

const props = withDefaults(
  defineProps<{
    title: string;
    description?: string;
    modelValue: any;
    categories: Category[];
    labelKey?: string;
    valueKey?: string;
  }>(),
  {
    labelKey: 'label',
    valueKey: 'value'
  }
);

const emit = defineEmits<{
  change: [value: any];
  scroll: [e: any];
}>();

const categoryContent = ref<HTMLElement>();
watch(
  () => props.modelValue,
  (_, __, cleanup) => {
    const body = categoryContent.value;
    if (!body?.animate || document.documentElement.hasAttribute('data-reduce-motion')) return;
    const effect = body.animate(
      [
        { opacity: 0.28, transform: 'translateY(9px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 310, easing: motion.expand }
    );
    cleanup(() => effect.cancel());
  },
  { flush: 'post' }
);

const scrollbarRef = ref();
const headerRef = ref<HTMLElement>();
const isSticky = ref(false);

const handleScroll = (e: any) => {
  // Android already pins tabs in CSS. Avoid reading layout and patching the
  // entire page when the heading scrolls across the sticky threshold.
  if (!isAndroidApp && headerRef.value) {
    const headerBottom = headerRef.value.offsetTop + headerRef.value.offsetHeight;
    isSticky.value = e.target.scrollTop >= headerBottom;
  }
  emit('scroll', e);
};

const scrollTo = (options: ScrollToOptions) => {
  scrollbarRef.value?.scrollTo(options);
};

defineExpose({ scrollbarRef, scrollTo });
</script>

<style scoped>
.sticky-tabs {
  background: inherit;
}
.android-liquidglass .sticky-tabs {
  position: sticky;
  top: calc(var(--safe-area-inset-top, 0px) + 64px);
  background: var(--canvas);
  transition: none;
}
/* Change only the pinned element, not an inherited property on every row. */
.android-liquidglass.header-collapsed .sticky-tabs {
  top: var(--safe-area-inset-top, 0px);
}
.android-liquidglass .tab-choices {
  background: transparent;
  border-color: transparent;
}
.android-liquidglass .tab-choices :deep(.page-padding) {
  padding-block: 9px;
}
</style>
