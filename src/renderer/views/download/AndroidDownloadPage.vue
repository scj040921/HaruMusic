<template>
  <main class="android-downloads">
    <header>
      <h1>下载</h1>
      <p>已下载 {{ completed.length }} 首</p>
    </header>
    <div class="download-actions">
      <miuix-button
        class="primary"
        type="primary"
        :aria-busy="preparing"
        :disabled="preparing || !completed.length"
        @click="playCollection()"
      >
        <i
          :class="preparing ? 'ri-loader-4-line animate-spin' : 'ri-play-fill'"
          aria-hidden="true"
        />
        播放已下载
      </miuix-button>
      <miuix-icon-button class="icon-only" aria-label="刷新下载" title="刷新" @click="refresh">
        <i class="ri-refresh-line" />
      </miuix-icon-button>
      <miuix-icon-button
        class="icon-only"
        aria-label="系统下载"
        title="系统下载"
        @click="openFolder"
      >
        <i class="ri-folder-music-line" />
      </miuix-icon-button>
    </div>
    <div class="download-search">
      <i class="ri-search-line" /><input
        v-model="query"
        type="search"
        placeholder="搜索歌曲或艺人"
        aria-label="搜索下载音乐"
      /><miuix-icon-button
        v-if="query"
        class="clear-query"
        aria-label="清除下载搜索"
        @click="query = ''"
      >
        <i class="ri-close-circle-fill" aria-hidden="true" />
      </miuix-icon-button>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <segmented-tabs
      v-model="selected"
      class="download-tabs"
      aria-label="下载状态"
      :options="statuses"
    />
    <p v-if="!filtered.length" class="empty">
      {{
        busy
          ? '正在读取下载…'
          : query
            ? '没有匹配的下载音乐。'
            : '暂无下载。在歌曲菜单或播放设置中选择「下载音乐」。'
      }}
    </p>
    <miuix-button
      v-if="selected === '失败' && filtered.length"
      class="clear-failed"
      @click="clearFailed"
    >
      清理失败任务
    </miuix-button>
    <ul class="download-list">
      <li v-for="task in filtered" :key="task.taskId">
        <img :src="downloadArtwork(task) || '/icon.png'" alt="" loading="lazy" />
        <div class="download-info">
          <strong>{{ task.songInfo.name }}</strong
          ><span>{{ task.songInfo.ar?.map((a) => a.name).join(' / ') }}</span>
          <span v-if="task.state === 'completed'">已下载 · {{ size(task.total) }}</span>
          <span v-else-if="task.state === 'error'" role="alert">{{ task.error }}</span>
          <template v-else
            ><progress
              :value="task.progress"
              max="100"
              :aria-label="task.songInfo.name + ' 下载进度'"
            /><span
              >{{
                task.state === 'queued' ? '等待网络 / 系统排队' : Math.round(task.progress) + '%'
              }}
              · {{ size(task.loaded) }}</span
            ></template
          >
        </div>
        <miuix-icon-button
          v-if="task.state === 'completed'"
          class="icon-control"
          aria-label="离线播放"
          :disabled="preparing"
          @click="playCollection(task)"
        >
          <i class="ri-play-fill" />
        </miuix-icon-button>
        <miuix-icon-button
          v-if="task.state === 'error'"
          class="icon-control"
          aria-label="重新解析并下载"
          :disabled="!!retrying"
          :aria-busy="retrying === task.taskId"
          @click="retry(task)"
        >
          <i
            :class="retrying === task.taskId ? 'ri-loader-4-line animate-spin' : 'ri-restart-line'"
          />
        </miuix-icon-button>
        <miuix-icon-button
          class="icon-control"
          :aria-label="task.state === 'completed' ? '删除下载文件' : '取消下载'"
          @click="remove(task)"
        >
          <i :class="task.state === 'completed' ? 'ri-delete-bin-line' : 'ri-close-line'" />
        </miuix-icon-button>
      </li>
    </ul>
  </main>
</template>
<script setup lang="ts">
import { MiuixButton, MiuixIconButton } from 'miuix-vue';
import { useMessage } from 'naive-ui';
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue';

import SegmentedTabs from '@/components/common/SegmentedTabs.vue';
import { useDownload } from '@/hooks/useDownload';
import { useManagedDialog } from '@/hooks/useManagedDialog';
import {
  type AndroidDownload,
  androidDownloads,
  downloadArtwork,
  filterDownloads,
  toOfflineSong
} from '@/services/androidDownloads';
import { queueDownloadMetadata } from '@/services/downloadMetadata';
import { usePlayerStore } from '@/store/modules/player';
import type { SongResult } from '@/types/music';
const statuses = ['全部', '下载中', '已完成', '失败'].map((value) => ({ label: value, value }));
const tasks = ref<AndroidDownload[]>([]),
  error = ref(''),
  busy = ref(false),
  selected = ref('全部'),
  query = ref('');
const { downloadMusic } = useDownload();
const player = usePlayerStore();
const message = useMessage();
const dialog = useManagedDialog();
let timer: ReturnType<typeof setTimeout> | undefined;
let active = false;
let refreshQueued = false;
const checkedMetadata = new Set<string>();
const filtered = computed(() => filterDownloads(tasks.value, selected.value, query.value));
const completed = computed(() => filterDownloads(tasks.value, '已完成', query.value));
const size = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
async function refresh() {
  clearTimeout(timer);
  if (busy.value) {
    refreshQueued = true;
    return;
  }
  busy.value = true;
  try {
    tasks.value = [...(await androidDownloads.list()).tasks];
    for (const task of tasks.value) {
      if (task.state !== 'completed' || checkedMetadata.has(task.taskId)) continue;
      checkedMetadata.add(task.taskId);
      queueDownloadMetadata(task.taskId);
    }
    error.value = '';
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
    if (refreshQueued && active && !document.hidden) {
      refreshQueued = false;
      void refresh();
    } else {
      refreshQueued = false;
      if (
        active &&
        !document.hidden &&
        tasks.value.some((t) => ['queued', 'downloading'].includes(t.state))
      )
        timer = setTimeout(refresh, 1500);
    }
  }
}
async function openFolder() {
  try {
    await androidDownloads.openFolder();
  } catch (e) {
    message.error((e as Error).message);
  }
}
const preparing = ref(false);
async function playCollection(task?: AndroidDownload) {
  if (preparing.value) return;
  const list = completed.value.map(toOfflineSong);
  const index = task ? list.findIndex((song) => song.id === `android-download:${task.taskId}`) : 0;
  if (!list.length || index < 0) return;
  preparing.value = true;
  const notice = message.loading('正在准备离线播放…', { duration: 0 });
  try {
    player.setPlayList(list, false, false, true);
    player.playListIndex = index;
    await player.setPlayMusic(list[index]);
  } catch (e) {
    message.error((e as Error).message);
  } finally {
    preparing.value = false;
    notice.destroy();
  }
}
const retrying = ref<string | null>(null);
async function retry(task: AndroidDownload) {
  if (retrying.value) return;
  retrying.value = task.taskId;
  try {
    if (await downloadMusic(task.songInfo as SongResult))
      await androidDownloads.remove({ taskId: task.taskId });
    await refresh();
  } catch (e) {
    message.error((e as Error).message);
  } finally {
    retrying.value = null;
  }
}
function clearFailed() {
  const ids = filtered.value.filter((task) => task.state === 'error').map((task) => task.taskId);
  dialog.warning({
    class: 'download-confirmation',
    showIcon: false,
    title: `清理 ${ids.length} 个失败任务？`,
    content: '移除这些任务及未完成文件，保留所有已下载音乐。',
    positiveText: '清理',
    negativeText: '保留',
    onPositiveClick: async () => {
      try {
        for (const taskId of ids) await androidDownloads.remove({ taskId });
      } catch (e) {
        message.error((e as Error).message);
      } finally {
        await refresh();
      }
    }
  });
}
function remove(task: AndroidDownload) {
  dialog.warning({
    class: 'download-confirmation',
    showIcon: false,
    title: task.state === 'completed' ? '删除下载文件？' : '取消下载？',
    content: task.songInfo.name,
    positiveText: task.state === 'completed' ? '删除' : '取消下载',
    negativeText: '保留',
    onPositiveClick: async () => {
      try {
        await androidDownloads.remove({ taskId: task.taskId });
        await refresh();
      } catch (e) {
        message.error((e as Error).message);
      }
    }
  });
}
const visibility = () => {
  if (active && !document.hidden) void refresh();
  else clearTimeout(timer);
};
const start = () => {
  if (active) return;
  active = true;
  void refresh();
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('haru-download-added', refresh);
};
onMounted(start);
onActivated(start);
onDeactivated(() => {
  active = false;
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', visibility);
  window.removeEventListener('haru-download-added', refresh);
});
onBeforeUnmount(() => {
  active = false;
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', visibility);
  window.removeEventListener('haru-download-added', refresh);
});
</script>
<style scoped>
.android-downloads.mobile-edge-body {
  padding-left: calc(16px + var(--safe-area-inset-left, 0px));
  padding-right: calc(16px + var(--safe-area-inset-right, 0px));
  max-width: 900px;
  margin-inline: auto;
}
.android-downloads {
  color: var(--text-primary, #111);
  min-height: 100%;
  background: var(--canvas, #fff);
}
h1 {
  font-size: 34px;
  font-weight: 700;
  margin: 12px 0 4px;
  letter-spacing: -0.04em;
}
header p,
.empty {
  color: var(--text-secondary, #77777c);
  line-height: 1.6;
}
.download-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 24px 0;
}
.download-actions .primary {
  flex: 1;
  min-width: 0;
  padding-inline: 8px;
}
.download-actions .icon-only {
  background: var(--surface-secondary);
  flex: 0 0 48px;
  min-height: 48px;
  font-size: 20px;
}
.download-search {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--surface-secondary, #f2f2f7);
  border-radius: 24px;
  padding: 0 12px;
}
.download-search input {
  min-width: 0;
  width: 100%;
  min-height: 44px;
  background: transparent;
  outline: none;
}
.download-search input::-webkit-search-cancel-button {
  appearance: none;
}
.download-search:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.clear-query {
  flex: 0 0 44px;
  min-height: 44px;
  color: var(--text-secondary);
}
.clear-failed {
  min-height: 44px;
  color: var(--accent, #fa2d48);
  margin-bottom: 12px;
}
.download-tabs {
  margin: 16px 0 4px;
}
.download-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.download-list li {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 14px 0;
  border-bottom: 1px solid var(--divider, #d9d9de);
}
.download-list img {
  width: 56px;
  height: 56px;
  margin-right: 6px;
  object-fit: cover;
  border-radius: 16px;
}
.download-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.download-info strong {
  font-size: 16px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.download-info span {
  font-size: 12px;
  color: var(--text-secondary, #77777c);
}
progress {
  appearance: none;
  border: 0;
  border-radius: 999px;
  overflow: hidden;
  width: 100%;
  height: 4px;
  accent-color: var(--accent, #fa2d48);
}
progress::-webkit-progress-bar {
  background: var(--surface-secondary, #f2f2f7);
}
progress::-webkit-progress-value {
  background: var(--accent);
  transition: width 220ms ease-out;
  border-radius: 999px;
}
.icon-control {
  min-width: 48px;
  min-height: 48px;
  border-radius: 999px;
  font-size: 24px;
  color: var(--text-primary, #111);
}
.icon-control:disabled {
  opacity: 0.45;
}
@media (max-width: 360px) {
  .download-list img {
    height: 44px;
    width: 44px;
  }
  .icon-control {
    min-width: 44px;
    font-size: 20px;
  }
}
.error {
  color: var(--accent, #fa2d48);
}
@media (prefers-reduced-motion: reduce) {
  progress::-webkit-progress-value {
    transition: none;
  }
}
</style>
