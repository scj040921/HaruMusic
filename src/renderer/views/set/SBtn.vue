<template>
  <miuix-button
    class="settings-miuix-button"
    :type="variant === 'primary' ? 'primary' : 'default'"
    :class="variant"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    @click="$emit('click', $event)"
  >
    <i v-if="loading" class="ri-loader-4-line animate-spin text-sm" />
    <slot />
  </miuix-button>
</template>

<script setup lang="ts">
import { MiuixButton } from 'miuix-vue';
defineOptions({ name: 'SBtn' });

withDefaults(
  defineProps<{
    variant?: 'default' | 'primary' | 'danger' | 'ghost';
    disabled?: boolean;
    loading?: boolean;
  }>(),
  {
    variant: 'default',
    disabled: false,
    loading: false
  }
);

defineEmits<{ click: [event: MouseEvent] }>();
</script>
<style scoped>
.settings-miuix-button {
  --m-color-secondary-variant: color-mix(in srgb, var(--text-primary) 10%, var(--canvas));
}
.danger:enabled {
  background: color-mix(in srgb, #ef3340 12%, var(--canvas));
  color: color-mix(in srgb, #ef3340 72%, var(--text-primary));
}
.ghost:enabled {
  background: transparent;
}
</style>
