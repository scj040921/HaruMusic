<template>
  <segmented-tabs v-model="type" :aria-label="t('common.search')" :options="options" />
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { SEARCH_TYPES } from '@/const/bar-const';

import SegmentedTabs from './SegmentedTabs.vue';

const { t } = useI18n();
const type = defineModel<number>({ required: true });
const options = computed(() =>
  SEARCH_TYPES.map((item) => ({ label: t(item.label), value: item.key }))
);
</script>
