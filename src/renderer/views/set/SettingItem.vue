<template>
  <div
    class="setting-item flex items-center justify-between px-5 py-4 transition-colors bg-transparent text-gray-900 dark:text-white border-b last:border-b-0"
    :class="[
      // 移动端垂直布局
      { 'max-md:flex-col max-md:items-start max-md:gap-3': !inline },
      // 可点击样式
      {
        'cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 active:bg-black/10 active:dark:bg-white/10':
          clickable
      },
      customClass
    ]"
    @click="handleClick"
  >
    <!-- 左侧：标题和描述 -->
    <div class="flex-1 min-w-0 mr-4">
      <div class="text-[15px] font-semibold">
        <slot name="title">{{ title }}</slot>
      </div>
      <div
        v-if="description || $slots.description"
        class="mt-1 text-[13px] text-gray-500 dark:text-gray-400 leading-normal"
      >
        <slot name="description">{{ description }}</slot>
      </div>
      <!-- 额外内容插槽 -->
      <div v-if="$slots.extra" class="mt-2">
        <slot name="extra"></slot>
      </div>
    </div>

    <!-- 右侧：操作区 -->
    <div
      v-if="$slots.action || $slots.default"
      class="flex items-center gap-2 flex-shrink-0 max-w-full max-md:min-h-11 max-md:flex-wrap"
      :class="{ 'max-md:w-full max-md:justify-end': !inline }"
    >
      <slot name="action">
        <slot></slot>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({
  name: 'SettingItem'
});

interface Props {
  /** 设置项标题 */
  title?: string;
  /** 设置项描述 */
  description?: string;
  /** 是否可点击 */
  clickable?: boolean;
  /** 是否保持水平布局（不响应移动端） */
  inline?: boolean;
  /** 自定义类名 */
  customClass?: string;
}

const props = withDefaults(defineProps<Props>(), {
  title: '',
  description: '',
  clickable: false,
  inline: false,
  customClass: ''
});

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const handleClick = (event: MouseEvent) => {
  if (props.clickable) {
    emit('click', event);
  }
};
</script>

<style scoped>
.setting-item {
  border-color: color-mix(in srgb, var(--text-primary) 9%, transparent);
}
</style>
