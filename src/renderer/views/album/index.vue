<template>
  <sticky-tab-page
    ref="pageRef"
    :title="t('comp.newAlbum.title')"
    :model-value="currentArea"
    :categories="areas"
    label-key="name"
    value-key="value"
    @change="handleAreaChange"
    @scroll="handleScroll"
  >
    <template #action>
      <div class="layout-picker" role="group" aria-label="专辑视图" :class="{ gridMode: !shelf }">
        <button type="button" aria-label="唱片架" :aria-pressed="shelf" @click="setLayout(true)">
          <i class="ri-book-shelf-line" aria-hidden="true" />
        </button>
        <button type="button" aria-label="网格" :aria-pressed="!shelf" @click="setLayout(false)">
          <i class="ri-grid-line" aria-hidden="true" />
        </button>
      </div>
    </template>
    <div class="section-stage">
      <transition name="section-swap">
        <div v-if="shelf" class="shelves">
          <template v-if="loading">
            <div v-for="i in 4" :key="i" class="skeleton-shimmer rounded-xl aspect-[1.6]" />
          </template>
          <album-shelf
            v-for="row in rows"
            :key="row[0].id + '-' + rowSize"
            :albums="row"
            @open="openAlbum"
            @play="playAlbum"
          />
        </div>
        <div
          v-else
          class="album-editorial-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6"
        >
          <!-- Loading State -->
          <template v-if="loading && page === 0">
            <div v-for="i in 15" :key="`loading-${i}`" class="space-y-3">
              <div class="aspect-square skeleton-shimmer rounded-2xl" />
              <div class="h-4 w-3/4 skeleton-shimmer rounded-lg" />
              <div class="h-3 w-1/2 skeleton-shimmer rounded-lg" />
            </div>
          </template>

          <!-- Content State -->
          <template v-else>
            <div
              v-for="(album, index) in albumList"
              :key="album.id"
              class="list-card group cursor-pointer animate-item"
              :style="{ animationDelay: calculateAnimationDelay(index % 5, 0.025) }"
              @click.stop="openAlbum(album)"
            >
              <!-- Cover Image -->
              <div
                class="relative aspect-square overflow-hidden rounded-2xl shadow-md group-hover:shadow-xl transition-all duration-500"
              >
                <img
                  :src="getImgUrl(album.picUrl, '400y400')"
                  :alt="album.name"
                  class="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                  loading="lazy"
                  crossorigin="anonymous"
                />

                <!-- Play Overlay -->
                <div
                  class="absolute inset-0 bg-transparent group-hover:bg-black/20 transition-colors duration-300 flex items-center justify-center"
                >
                  <div
                    class="play-icon w-12 h-12 rounded-full bg-white/90 flex items-center justify-center opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100 transition-all duration-300 shadow-xl"
                    @click.stop="playAlbum(album)"
                  >
                    <i class="ri-play-fill text-2xl text-neutral-900 ml-1"></i>
                  </div>
                </div>

                <!-- Album Size Badge -->
                <div
                  v-if="album.size"
                  class="absolute top-3 left-3 px-2 py-1 rounded-lg bg-black/40 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                >
                  <i class="ri-music-2-fill"></i>
                  {{ album.size }} {{ t('comp.playlistDrawer.count') }}
                </div>
              </div>

              <!-- Info -->
              <div class="mt-3 space-y-1">
                <h3
                  class="text-sm md:text-base font-bold text-neutral-900 dark:text-white line-clamp-1 group-hover:text-primary transition-colors"
                >
                  {{ album.name }}
                </h3>
                <p
                  v-if="getArtistNames(album)"
                  class="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-1"
                >
                  {{ getArtistNames(album) }}
                </p>
              </div>
            </div>
          </template>
        </div>
      </transition>
    </div>
    <!-- 加载更多 -->
    <div v-if="isLoadingMore" class="flex justify-center items-center py-8">
      <n-spin size="small" />
      <span class="ml-2 text-neutral-500">{{ t('comp.homeListItem.loading') }}</span>
    </div>
    <div v-if="!hasMore && albumList.length > 0" class="text-center py-8 text-neutral-500">
      {{ t('comp.recommendSonglist.empty') }}
    </div>
  </sticky-tab-page>
</template>

<script lang="ts" setup>
import { useMediaQuery } from '@vueuse/core';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';

import { getNewAlbums } from '@/api/album';
import { getAlbum } from '@/api/list';
import { navigateToMusicList } from '@/components/common/MusicListNavigator';
import StickyTabPage from '@/components/common/StickyTabPage.vue';
import { playTrack } from '@/services/playbackController';
import { usePlaylistStore } from '@/store/modules/playlist';
import type { Album } from '@/types/album';
import { calculateAnimationDelay, getImgUrl } from '@/utils';

import AlbumShelf from './AlbumShelf.vue';

defineOptions({
  name: 'Album'
});

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const pageRef = ref();

const TOTAL_ITEMS = 30;

const areas = computed(() => [
  { name: t('comp.pages.album.area.all'), value: 'ALL' },
  { name: t('comp.pages.album.area.chinese'), value: 'ZH' },
  { name: t('comp.pages.album.area.western'), value: 'EA' },
  { name: t('comp.pages.album.area.korea'), value: 'KR' },
  { name: t('comp.pages.album.area.japan'), value: 'JP' }
]);

const albumList = ref<Album[]>([]);
const shelf = ref(localStorage.getItem('album-layout') !== 'grid');
// Reserve at least 44 CSS pixels per spine on phones.
const compact = useMediaQuery('(max-width: 423px)');
const narrow = useMediaQuery('(max-width: 319px)');
const rowSize = computed(() => (narrow.value ? 3 : compact.value ? 4 : 5));
const rows = computed(() => {
  const groups: Album[][] = [];
  for (let i = 0; i < albumList.value.length; i += rowSize.value)
    groups.push(albumList.value.slice(i, i + rowSize.value));
  return groups;
});
function setLayout(value: boolean) {
  if (shelf.value === value) return;
  shelf.value = value;
  localStorage.setItem('album-layout', shelf.value ? 'shelf' : 'grid');
}
const page = ref(0);
const hasMore = ref(true);
const isLoadingMore = ref(false);
const loading = ref(false);

const currentArea = ref((route.query.area as string) || 'ALL');

const handleAreaChange = (value: string) => {
  router.replace({ query: { area: value } });
};

let requestId = 0;
const loadList = async (area: string, isLoadMore = false) => {
  if (!hasMore.value && isLoadMore) return;
  const id = ++requestId;
  if (isLoadMore) {
    isLoadingMore.value = true;
  } else {
    loading.value = true;
    page.value = 0;
    albumList.value = [];
    await nextTick();
    pageRef.value?.scrollTo({ top: 0 });
  }

  try {
    const params = {
      area: area,
      limit: TOTAL_ITEMS,
      offset: page.value * TOTAL_ITEMS
    };
    const { data } = await getNewAlbums(params);
    if (id !== requestId || area !== currentArea.value) return;
    const albums = Array.isArray(data?.albums) ? data.albums : [];

    if (isLoadMore) {
      albumList.value.push(...albums);
    } else {
      albumList.value = albums;
    }

    hasMore.value = albums.length === TOTAL_ITEMS;
    page.value++;
  } catch (error) {
    console.error('加载专辑列表失败:', error);
  } finally {
    if (id === requestId) {
      loading.value = false;
      isLoadingMore.value = false;
    }
  }
};

const handleScroll = (e: any) => {
  const { scrollTop, scrollHeight, clientHeight } = e.target;
  if (
    !loading.value &&
    scrollTop + clientHeight >= scrollHeight - 100 &&
    !isLoadingMore.value &&
    hasMore.value
  ) {
    loadList(currentArea.value, true);
  }
};

const getArtistNames = (album: any) => {
  if (album.artists) {
    return album.artists.map((ar: any) => ar.name).join(' / ');
  }
  return '';
};

const openAlbum = async (album: any) => {
  try {
    navigateToMusicList(router, {
      id: album.id,
      type: 'album',
      name: album.name,
      listInfo: {
        ...album,
        coverImgUrl: album.picUrl
      },
      canRemove: false
    });
  } catch (error) {
    console.error('Failed to navigate to album:', error);
  }
};

const playAlbum = async (album: any) => {
  try {
    const { data } = await getAlbum(album.id);
    if (data.code === 200 && data.songs?.length > 0) {
      const playlistStore = usePlaylistStore();

      const albumCover = data.album?.picUrl || album.picUrl;
      const playlist = data.songs.map((s: any) => ({
        id: s.id,
        name: s.name,
        source: 'netease',
        song: s,
        ...s,
        picUrl: s.al?.picUrl || albumCover,
        playLoading: false
      }));

      playlistStore.setPlayList(playlist, false, false);
      await playTrack(playlist[0], true);
    }
  } catch (error) {
    console.error('Failed to play album:', error);
  }
};

onMounted(() => {
  currentArea.value = (route.query.area as string) || 'ALL';
  loadList(currentArea.value);
});

watch(
  () => route.query.area,
  (newArea) => {
    if (newArea && newArea !== currentArea.value) {
      currentArea.value = newArea as string;
      loadList(newArea as string);
    }
  }
);
</script>

<style lang="scss" scoped>
.shelves {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 344px), 1fr));
  gap: 32px 36px;
}
.layout-picker {
  position: absolute;
  inset-inline-end: var(--page-pr);
  top: 17px;
  display: flex;
  background: color-mix(in srgb, var(--text-primary) 7%, var(--canvas));
  border-radius: var(--radius-pill);
  corner-shape: var(--corner-capsule);
  padding: 0 3px;
  &::before {
    content: '';
    position: absolute;
    inset: 4px auto 4px 4px;
    width: 42px;
    border-radius: inherit;
    corner-shape: inherit;
    background: var(--canvas);
    box-shadow: 0 2px 6px #1718211a;
  }
  &.gridMode::before {
    transform: translateX(44px);
  }
  button {
    position: relative;
    width: 44px;
    height: 44px;
    font-size: 20px;
    color: var(--text-secondary);
    &[aria-pressed='true'] {
      color: var(--text-primary);
    }
  }
}
html:not([data-reduce-motion]) .layout-picker::before {
  transition: transform 300ms var(--haru-settle);
}
:deep(h1) {
  font-size: 30px;
  line-height: 1.16;
  padding-inline-end: 106px;
  margin-bottom: 0;
}
html:not([data-reduce-motion]) .animate-item {
  animation: fadeInUp 0.32s cubic-bezier(0.16, 1, 0.3, 1) backwards;
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
