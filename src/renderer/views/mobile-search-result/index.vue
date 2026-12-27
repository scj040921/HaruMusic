<template>
  <div class="mobile-search-result">
    <!-- 搜索结果头部 -->
    <div class="result-header" :class="{ 'safe-area-top': hasSafeArea }">
      <button
        v-if="!isAndroidApp"
        type="button"
        class="header-back"
        :aria-label="t('search.button.back')"
        @click="goBack"
      >
        <i class="ri-arrow-left-s-line"></i>
      </button>
      <button
        type="button"
        class="search-query"
        :aria-label="t('comp.search') + ' · ' + keyword"
        @click="openSearch"
      >
        <i class="ri-search-line" aria-hidden="true"></i>
        <span>{{ keyword }}</span>
      </button>
    </div>

    <!-- 搜索类型标签 -->
    <div class="px-4 py-2">
      <search-type-tabs :model-value="searchType" @update:model-value="selectType" />
    </div>

    <!-- 搜索结果列表 -->
    <div ref="resultContent" class="result-content section-stage" @scroll="handleScroll">
      <transition name="section-swap">
        <!-- 加载中 -->
        <div v-if="searchPending && !results.length" class="loading-state" role="status">
          <n-spin size="medium" />
          <span class="ml-2">{{ t('search.loading.searching') }}</span>
        </div>

        <!-- 搜索结果 -->
        <div v-else-if="results.length" class="result-list">
          <!-- 歌曲搜索 -->
          <template v-if="searchType === SEARCH_TYPE.MUSIC">
            <song-item
              v-for="item in results"
              :key="item.id"
              :item="item"
              :is-next="true"
              @play="handlePlay"
            />
          </template>

          <!-- 专辑/歌单/MV 搜索 -->
          <template v-else>
            <search-item
              v-for="item in results"
              :key="item.id"
              :data-result-id="item.id"
              :item="item"
              class="mb-3"
            />
          </template>

          <!-- 加载更多 -->
          <div v-if="isLoadingMore || searchPending" class="loading-more" role="status">
            <n-spin size="small" />
            <span class="ml-2">{{ t('search.loading.more') }}</span>
          </div>
        </div>

        <!-- 无结果 -->
        <div v-else-if="!searchPending" class="empty-state">
          <i :class="searchFailed ? 'ri-wifi-off-line' : 'ri-search-line'" aria-hidden="true"></i>
          <span>{{
            t(searchFailed ? 'search.error.searchFailed' : 'comp.musicList.noSearchResults')
          }}</span>
          <miuix-button v-if="searchFailed" @click="performSearch()">
            {{ t('common.retry') }}
          </miuix-button>
        </div>
      </transition>
    </div>
  </div>
</template>

<script setup lang="ts">
import { MiuixButton } from 'miuix-vue';
import { computed, inject, onActivated, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

import { getSearch } from '@/api/search';
import SearchItem from '@/components/common/SearchItem.vue';
import SearchTypeTabs from '@/components/common/SearchTypeTabs.vue';
import SongItem from '@/components/common/SongItem.vue';
import { SEARCH_TYPE } from '@/const/bar-const';
import { searchPluginCatalogs } from '@/services/musicSource/search';
import { usePlayerStore } from '@/store/modules/player';
import { useSearchStore } from '@/store/modules/search';
import { isAndroidApp } from '@/utils';

defineOptions({ name: 'MobileSearchResult' });
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const playerStore = usePlayerStore();
const searchStore = useSearchStore();

// 注入是否有安全区域
const hasSafeArea = inject('hasSafeArea', false);

// 搜索关键词
const keyword = ref((route.query.keyword as string) || '');

// 搜索类型
const searchType = ref(Number(route.query.type) || searchStore.searchType || 1);

// 搜索结果
const results = ref<any[]>([]);
const loading = ref(false);
const searchFailed = ref(false);
const resultContent = ref<HTMLElement | null>(null);
const pluginLoading = ref(false);
const searchPending = computed(() => loading.value || pluginLoading.value);
let searchRequest: AbortController | undefined;
let requestedKey = '';
let scrollPosition = 0;
onActivated(() => {
  if (resultContent.value) resultContent.value.scrollTop = scrollPosition;
});

// 分页
const ITEMS_PER_PAGE = 30;
const page = ref(1);
const hasMore = ref(true);
const isLoadingMore = ref(false);

// 执行搜索
const performSearch = async (isLoadMore = false) => {
  const keywords = keyword.value;
  const type = searchType.value;
  if (!keywords) return;

  if (isLoadMore) {
    if (loading.value || !hasMore.value || isLoadingMore.value) return;
    isLoadingMore.value = true;
  } else {
    searchRequest?.abort();
    searchRequest = new AbortController();
    loading.value = true;
    searchFailed.value = false;
    pluginLoading.value = false;
    isLoadingMore.value = false;
    results.value = [];
    scrollPosition = 0;
    if (resultContent.value) resultContent.value.scrollTop = 0;
    page.value = 1;
    hasMore.value = true;
  }

  const signal = searchRequest?.signal;
  if (!signal || signal.aborted) return;
  if (!isLoadMore && type === SEARCH_TYPE.MUSIC && isAndroidApp) {
    pluginLoading.value = true;
    void searchPluginCatalogs(keywords, signal, (songs) => {
      results.value.push(...songs);
    })
      .catch((error) => {
        if (!signal.aborted) console.error(t('search.error.searchFailed'), error);
      })
      .finally(() => {
        if (!signal.aborted) pluginLoading.value = false;
      });
  }

  try {
    const { data } = await getSearch(
      {
        keywords,
        type,
        limit: ITEMS_PER_PAGE,
        offset: (page.value - 1) * ITEMS_PER_PAGE
      },
      signal
    );
    if (signal.aborted || keywords !== keyword.value || type !== searchType.value) return;
    const result = data.result || {};
    let items: any[] = [];
    if (type === SEARCH_TYPE.MUSIC) {
      items = (result.songs || []).map((item: any) => ({
        ...item,
        picUrl: item.al?.picUrl || item.picUrl,
        artists: item.ar
      }));
    } else if (type === SEARCH_TYPE.ALBUM) {
      items = (result.albums || []).map((item: any) => ({
        ...item,
        desc: `${item.artist?.name || ''} ${item.company || ''}`,
        type: 'album'
      }));
    } else if (type === SEARCH_TYPE.PLAYLIST) {
      items = (result.playlists || []).map((item: any) => ({
        ...item,
        picUrl: item.coverImgUrl,
        playCount: item.playCount,
        desc: item.creator?.nickname || '',
        type: 'playlist'
      }));
    } else if (type === SEARCH_TYPE.MV) {
      items = (result.mvs || []).map((item: any) => ({
        ...item,
        picUrl: item.cover,
        playCount: item.playCount,
        desc: item.artists?.map((artist: any) => artist.name).join('/') || '',
        type: 'mv'
      }));
    }
    results.value.push(...items);
    hasMore.value = items.length === ITEMS_PER_PAGE;
    page.value++;
  } catch (error) {
    if (!signal.aborted) {
      if (!isLoadMore) {
        hasMore.value = false;
        searchFailed.value = true;
      }
      console.error(t('search.error.searchFailed'), error);
    }
  } finally {
    if (!signal.aborted) {
      loading.value = false;
      isLoadingMore.value = false;
    }
  }
};

// 选择搜索类型
const selectType = (type: number) => {
  if (searchType.value === type) return;

  searchType.value = type;
  searchStore.searchType = type;

  // 更新路由查询参数
  router.replace({
    query: {
      ...route.query,
      type: type.toString()
    }
  });
};

// 滚动加载更多
const handleScroll = (e: Event) => {
  const target = e.target as HTMLElement;
  const { scrollTop, scrollHeight, clientHeight } = target;
  if (!target.isConnected) return;
  scrollPosition = scrollTop;

  if (scrollTop + clientHeight >= scrollHeight - 100) {
    performSearch(true);
  }
};

// 播放音乐
const handlePlay = (item: any) => {
  playerStore.prepareSongPlayback(item, results.value);
};

// 返回
const goBack = () => {
  router.back();
};

// 打开搜索
const openSearch = () => {
  router.push({ path: '/mobile-search', query: { keyword: keyword.value } });
};

// 监听路由变化
watch(
  () => [route.path, route.query.keyword, route.query.type],
  () => {
    const query = route.query;
    if (route.path === '/mobile-search') requestedKey = '';
    if (route.path === '/mobile-search-result' && query.keyword) {
      keyword.value = query.keyword as string;
      searchType.value = Number(query.type) || searchStore.searchType || 1;
      const key = searchType.value + '/' + keyword.value;
      if (requestedKey === key && !searchFailed.value) return;
      requestedKey = key;
      performSearch();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => searchRequest?.abort());
</script>

<style lang="scss" scoped>
.mobile-search-result {
  @apply fixed inset-0;
  background: var(--canvas, #fff);
  color: var(--text-primary, #111);
  @apply flex flex-col;
}

.result-header {
  @apply flex items-center gap-3 px-4 py-2;

  &.safe-area-top {
    padding-top: 12px;
  }
}

.header-back {
  @apply flex items-center justify-center;
  @apply w-10 h-10 rounded-full text-xl;
  @apply text-gray-600 dark:text-gray-300;
  @apply active:bg-gray-100 dark:active:bg-gray-800;
}

.search-query {
  @apply flex items-center gap-3 px-4 text-left text-base font-semibold;
  min-width: 0;
  flex: 1;
  min-height: 48px;
  border-radius: 999px;
  background: var(--surface-secondary);

  i {
    color: var(--text-secondary);
  }
  span {
    @apply truncate;
  }
}

.search-query,
.header-back {
  transition:
    background-color 180ms ease-out,
    transform 220ms cubic-bezier(0.2, 1.4, 0.3, 1);
}

.search-query:active,
.header-back:active {
  transform: scale(0.95);
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .search-query,
  .header-back {
    transition: none;
  }
}

.result-content {
  @apply flex-1 overflow-y-auto;
  min-height: 0;
  scroll-padding-bottom: var(--floating-bottom-space, 96px);
}

/* Touch WebViews can keep :hover after navigation, shifting the landing point. */
@media (hover: none) {
  .result-content :deep(.search-item .aspect-square),
  .result-content :deep(.search-item .aspect-square .n-image) {
    transform: none !important;
    transition: none !important;
  }
}

.loading-state {
  @apply flex flex-col items-center justify-center py-20;
  @apply text-gray-500 dark:text-gray-400;
}

.result-list {
  padding: 8px 12px var(--floating-bottom-space, calc(96px + var(--safe-area-inset-bottom, 0px)));
}

.loading-more {
  @apply flex justify-center items-center py-4;
  @apply text-gray-500 dark:text-gray-400;
}

.empty-state {
  @apply flex flex-col items-center justify-center py-20;
  @apply text-gray-400 dark:text-gray-500;

  i {
    @apply text-3xl mb-4;
  }

  button {
    color: var(--accent);
    margin-top: 12px;
  }
}
</style>
