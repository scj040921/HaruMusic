<template>
  <div class="mobile-search-page">
    <!-- 搜索头部 -->
    <div class="search-header" :class="{ 'safe-area-top': hasSafeArea }">
      <miuix-icon-button
        v-if="!isAndroidApp"
        class="header-back"
        :aria-label="t('search.button.back')"
        @click="goBack"
      >
        <i class="ri-arrow-left-s-line"></i>
      </miuix-icon-button>
      <div class="search-input-wrapper">
        <i class="ri-search-line search-icon"></i>
        <input
          ref="searchInputRef"
          v-model="searchValue"
          type="search"
          enterkeyhint="search"
          :aria-label="t('common.search')"
          class="search-input"
          :placeholder="hotSearchKeyword"
          @input="handleInput"
          @keydown.enter="handleSearch"
        />
        <miuix-icon-button
          v-if="searchValue"
          class="clear-icon"
          :aria-label="t('common.clear')"
          @click="clearSearch"
        >
          <i class="ri-close-circle-fill" />
        </miuix-icon-button>
      </div>
      <miuix-button
        class="search-button"
        type="primary"
        :disabled="!searchValue.trim()"
        @click="handleSearch"
      >
        {{ t('common.search') }}
      </miuix-button>
    </div>

    <!-- 搜索类型标签 -->
    <div class="px-4 py-2">
      <search-type-tabs :model-value="searchType" @update:model-value="selectType" />
    </div>

    <!-- 搜索内容区域 -->
    <div class="search-content">
      <!-- 搜索建议 -->
      <div v-if="suggestions.length > 0" class="search-section">
        <div class="section-title">{{ t('search.suggestions') }}</div>
        <div class="suggestion-list">
          <button
            type="button"
            v-for="(item, index) in suggestions"
            :key="index"
            class="suggestion-item"
            @click="selectSuggestion(item)"
          >
            <i class="ri-search-line"></i>
            <span>{{ item }}</span>
          </button>
        </div>
      </div>

      <!-- 搜索历史 -->
      <div v-else-if="searchHistory.length > 0" class="search-section">
        <div class="section-header">
          <span class="section-title">{{ t('search.history') }}</span>
          <button type="button" class="clear-history" @click="clearHistory">
            {{ t('common.clear') }}
          </button>
        </div>
        <div class="history-tags">
          <button
            type="button"
            v-for="(item, index) in searchHistory"
            :key="index"
            class="history-tag"
            @click="selectSuggestion(item)"
          >
            {{ item }}
          </button>
        </div>
      </div>

      <!-- 热门搜索 -->
      <div v-if="hotSearchList.length > 0 && !searchValue" class="search-section">
        <div class="section-title">{{ t('search.hot') }}</div>
        <div class="hot-list">
          <button
            type="button"
            v-for="(item, index) in hotSearchList"
            :key="index"
            class="hot-item"
            @click="selectSuggestion(item.searchWord)"
          >
            <span class="hot-rank" :class="{ top: index < 3 }">{{ index + 1 }}</span>
            <span class="hot-word">{{ item.searchWord }}</span>
            <span v-if="item.iconUrl" class="hot-icon">
              <img :src="item.iconUrl" alt="" />
            </span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useDebounceFn } from '@vueuse/core';
import { MiuixButton, MiuixIconButton } from 'miuix-vue';
import { inject, nextTick, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

import { getHotSearch, getSearchKeyword } from '@/api/home';
import { getSearchSuggestions } from '@/api/search';
import SearchTypeTabs from '@/components/common/SearchTypeTabs.vue';
import { useSearchStore } from '@/store/modules/search';
import { isAndroidApp } from '@/utils';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const searchStore = useSearchStore();

// 注入是否有安全区域
const hasSafeArea = inject('hasSafeArea', false);

// 搜索值
const searchValue = ref(typeof route.query.keyword === 'string' ? route.query.keyword : '');
const searchInputRef = ref<HTMLInputElement | null>(null);

// 热门搜索关键词占位符
const hotSearchKeyword = ref('搜索音乐、歌手、歌单');

// 搜索类型
const searchType = ref(searchStore.searchType || 1);

// 搜索建议
const suggestions = ref<string[]>([]);

// 搜索历史
const HISTORY_KEY = 'mobile_search_history';
const searchHistory = ref<string[]>([]);

// 热门搜索
const hotSearchList = ref<any[]>([]);

// 加载热门搜索关键词
const loadHotSearchKeyword = async () => {
  try {
    const { data } = await getSearchKeyword();
    hotSearchKeyword.value = data?.data?.showKeyword || '搜索歌曲、艺人或专辑';
  } catch (e) {
    console.error('加载热门搜索关键词失败:', e);
  }
};

// 加载热门搜索列表
const loadHotSearchList = async () => {
  try {
    const { data } = await getHotSearch();
    hotSearchList.value = data.data || [];
  } catch (e) {
    console.error('加载热门搜索失败:', e);
  }
};

// 加载搜索历史
const loadSearchHistory = () => {
  try {
    const history = localStorage.getItem(HISTORY_KEY);
    searchHistory.value = history ? JSON.parse(history) : [];
  } catch (e) {
    console.error('加载搜索历史失败:', e);
    searchHistory.value = [];
  }
};

// 保存搜索历史
const saveSearchHistory = (keyword: string) => {
  if (!keyword.trim()) return;

  // 移除重复项并添加到开头
  const history = searchHistory.value.filter((item) => item !== keyword);
  history.unshift(keyword);

  // 最多保存20条
  searchHistory.value = history.slice(0, 20);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(searchHistory.value));
};

// 清除搜索历史
const clearHistory = () => {
  searchHistory.value = [];
  localStorage.removeItem(HISTORY_KEY);
};

// 获取搜索建议（防抖）
const debouncedGetSuggestions = useDebounceFn(async (keyword: string) => {
  if (!keyword.trim()) {
    suggestions.value = [];
    return;
  }
  const items = await getSearchSuggestions(keyword);
  if (keyword === searchValue.value) suggestions.value = items;
}, 300);

// 处理输入
const handleInput = () => {
  debouncedGetSuggestions(searchValue.value);
};

// 清除搜索
const clearSearch = () => {
  searchValue.value = '';
  searchInputRef.value?.focus();
  suggestions.value = [];
};

// 选择搜索类型
const selectType = (type: number) => {
  searchType.value = type;
  searchStore.searchType = type;
};

// 选择建议
const selectSuggestion = (keyword: string) => {
  searchValue.value = keyword;
  handleSearch();
};

// 执行搜索
const handleSearch = () => {
  const keyword = searchValue.value.trim();
  if (!keyword) return;

  // 保存搜索历史
  saveSearchHistory(keyword);

  // 跳转到搜索结果页
  router.push({
    path: '/mobile-search-result',
    query: {
      keyword,
      type: searchType.value
    }
  });
};

// 返回上一页
const goBack = () => {
  router.back();
};

onMounted(() => {
  loadHotSearchKeyword();
  loadHotSearchList();
  loadSearchHistory();
  nextTick(() => {
    searchInputRef.value?.focus();
  });
});
</script>

<style lang="scss" scoped>
.mobile-search-page {
  @apply fixed inset-0 z-50;
  @apply bg-light dark:bg-black;
  @apply flex flex-col;
}

.search-header {
  @apply flex items-center gap-2 px-4 py-2;

  &.safe-area-top {
    padding-top: 12px;
  }
}

.header-back {
  @apply flex items-center justify-center;
  @apply w-8 h-8 rounded-full text-2xl;
  @apply text-gray-600 dark:text-gray-300;
  @apply active:bg-gray-100 dark:active:bg-gray-800;
}

.search-input-wrapper {
  @apply flex-1 flex items-center gap-2;
  @apply bg-gray-100 dark:bg-gray-800 rounded-full;
  @apply pl-4 min-w-0;
  min-height: 44px;
  &:focus-within {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
  }
  &:has(input:focus-visible) {
    outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
  }
}

.search-icon {
  @apply text-gray-400 text-lg;
}

.search-input {
  @apply flex-1 min-w-0 bg-transparent border-none outline-none;
  &::-webkit-search-cancel-button {
    appearance: none;
  }
  @apply text-gray-900 dark:text-white text-base;

  &::placeholder {
    @apply text-gray-400;
  }
}

.clear-icon {
  @apply text-gray-400 text-lg cursor-pointer;
}

.search-content {
  @apply flex-1 overflow-y-auto px-4 py-3;
}

.search-section {
  @apply mb-6;
}

.section-header {
  @apply flex items-center justify-between mb-3;
}

.section-title {
  @apply text-sm font-medium text-gray-500 dark:text-gray-400 mb-3;
}

.clear-history {
  min-height: 44px;
  @apply text-sm text-gray-400 dark:text-gray-500;
}

.suggestion-list {
  @apply space-y-1;
}

.suggestion-item,
.hot-item {
  width: 100%;
  text-align: left;
}
.suggestion-item {
  @apply flex items-center gap-3 py-3;
  @apply text-gray-700 dark:text-gray-200;
  @apply active:bg-gray-50 dark:active:bg-gray-800;

  i {
    @apply text-gray-400;
  }
}

.history-tags {
  @apply flex flex-wrap gap-2;
}

.history-tag {
  @apply px-3 py-1.5 rounded-full text-sm;
  min-height: 44px;
  @apply bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300;
  @apply active:bg-gray-200 dark:active:bg-gray-700;
}

.hot-list {
  @apply space-y-1;
}

.hot-item {
  @apply flex items-center gap-3 py-2.5;
  @apply active:bg-gray-50 dark:active:bg-gray-800;
}

.hot-rank {
  @apply w-5 text-center text-sm font-medium text-gray-400;

  &.top {
    @apply text-red-500;
  }
}

.hot-word {
  @apply flex-1 text-gray-700 dark:text-gray-200;
}

.hot-icon {
  img {
    @apply h-4;
  }
}
</style>
