<template>
  <div v-if="issue" class="playback-issue" :class="{ floating }">
    <div class="issue-row">
      <button class="issue-copy" :aria-expanded="expanded" @click="expanded = !expanded">
        <strong role="status">{{ issue.song.name }}</strong>
        <span
          >{{ summary }} <i :class="expanded ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'"
        /></span>
      </button>
      <button class="issue-action" @click="retry">重试</button>
      <button class="issue-action" @click="configure = true">音源</button>
      <button class="issue-dismiss" aria-label="关闭提示" @click="issue = null">
        <i class="ri-close-line" />
      </button>
    </div>
    <p v-if="expanded">{{ issue.reason }}</p>
  </div>
  <music-source-settings
    v-if="loaded"
    v-model:show="configure"
    :sources="settings.setData.enabledMusicSources"
  />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';

import { playbackIssue as issue } from '@/services/playbackIssue';
import { useSettingsStore } from '@/store';

defineProps<{ floating?: boolean }>();
const MusicSourceSettings = defineAsyncComponent(
  () => import('@/components/settings/MusicSourceSettings.vue')
);
const settings = useSettingsStore();
const configure = ref(false);
const loaded = ref(false);
watch(configure, (open) => {
  if (open) loaded.value = true;
});
const expanded = ref(false);
watch(issue, () => {
  expanded.value = false;
});
const summary = computed(() => {
  const reason = issue.value?.reason || '';
  if (reason.includes('拒绝访问')) return '音源拒绝访问';
  if (reason.includes('超时')) return '音源响应超时';
  if (reason.includes('没有启用')) return '请配置可用音源';
  return '未找到可用音轨';
});
async function retry() {
  const target = issue.value;
  const { usePlaylistStore } = await import('@/store/modules/playlist');
  const { playTrack } = await import('@/services/playbackController');
  if (!target || target !== issue.value) return;
  const song = { ...target.song, playMusicUrl: undefined, expiredAt: undefined };
  if (target.startTime) await playTrack(song, true, { startTime: target.startTime });
  else await usePlaylistStore().setPlay(song);
}
</script>

<style scoped>
.playback-issue {
  margin: 8px 16px 0;
  background: var(--surface-secondary, #f2f2f7);
  color: var(--text-primary, #111);
  padding: 8px 0 8px 12px;
  border-radius: 20px;
}
:global(.dark) .playback-issue {
  background: #1c1c1e;
  color: white;
}
.floating {
  position: fixed;
  inset-inline: 0;
  top: calc(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)) + 72px);
  z-index: 3400;
  box-shadow: 0 8px 24px #0002;
}
.issue-row {
  display: flex;
  align-items: center;
}
button {
  min-height: 44px;
  min-width: 44px;
  font-size: 14px;
}
.issue-copy {
  flex: 1;
  min-width: 0;
  text-align: left;
}
.issue-copy strong,
.issue-copy span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.issue-copy span,
p {
  font-size: 13px;
  opacity: 0.72;
}
.issue-dismiss {
  font-size: 18px;
  opacity: 0.7;
}
.issue-action {
  color: var(--accent, #fa2d48);
  font-weight: 600;
}
p {
  margin: 8px 12px 0 0;
  max-height: 24dvh;
  overflow: auto;
  overflow-wrap: anywhere;
}
</style>
