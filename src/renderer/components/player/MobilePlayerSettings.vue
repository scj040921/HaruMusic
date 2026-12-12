<template>
  <!-- Stay inside the player's focus scope; body teleport lets its drawer steal focus. -->
  <Transition name="settings-drawer">
    <div
      v-if="visible"
      class="fixed inset-0 z-[99999] flex items-end justify-center"
      @click.self="close"
    >
      <!-- 遮罩层 -->
      <div class="absolute inset-0 bg-black/50" @click="close"></div>

      <!-- 弹窗内容 - 磨砂玻璃效果 -->
      <div
        ref="settingsPanel"
        role="dialog"
        aria-modal="true"
        :aria-label="t('player.settings.title')"
        tabindex="-1"
        class="mobile-settings-panel relative bg-gray-900/40 backdrop-blur-2xl overflow-hidden flex flex-col border border-white/10 shadow-2xl"
      >
        <!-- 顶部拖拽条 -->
        <div
          class="settings-grip flex items-center justify-center flex-shrink-0"
          @pointerdown="startDrag"
          @pointermove="moveDrag"
          @pointerup="finishDrag"
          @pointercancel="finishDrag"
          @lostpointercapture="finishDrag"
        >
          <div class="w-10 h-1 rounded-full bg-white/30"></div>
        </div>

        <!-- 标题栏 -->
        <div class="flex items-center justify-between px-5 pb-4 flex-shrink-0">
          <h2 class="text-lg font-semibold text-white">
            {{ t('player.settings.title') }}
          </h2>
          <button
            @click="close"
            aria-label="关闭播放设置"
            class="w-11 h-11 rounded-full flex items-center justify-center text-white/60 hover:bg-white/10"
          >
            <i class="ri-close-line text-xl"></i>
          </button>
        </div>

        <!-- 内容区域 -->
        <div class="flex-1 overflow-y-auto px-5 pb-6">
          <div v-if="isAndroidApp" class="mobile-download-options">
            <button
              :disabled="
                isDownloading ||
                !playerStore.playMusic.id ||
                playerStore.playMusic.source === 'local'
              "
              @click="downloadMusic(playerStore.playMusic)"
            >
              <i class="ri-download-line" />
              {{ isDownloading ? '正在解析下载地址…' : '下载音乐' }}
            </button>
            <button @click="openDownloads"><i class="ri-folder-music-line" /> 下载管理</button>
          </div>
          <details class="playback-diagnostics">
            <summary>播放诊断</summary>
            <p>记录最近五次点播的取源、缓冲时间，不含音频地址或账号凭据。</p>
            <button type="button" @click="copyDiagnostics">{{ copyLabel }}</button>
            <textarea aria-label="播放诊断内容" readonly :value="diagnosticText" />
          </details>
          <!-- 播放速度 -->
          <div class="mb-6">
            <div class="flex items-center justify-between mb-3">
              <span class="text-sm font-medium text-white/80">
                {{ t('player.settings.playbackSpeed') }}
              </span>
              <span class="text-sm text-[#ff657b] font-medium">{{ playbackRate }}x</span>
            </div>
            <div class="setting-options playback-speeds">
              <button
                v-for="option in speedOptions"
                :key="option"
                :aria-pressed="playbackRate === option"
                @click="setSpeed(option)"
                class="px-4 py-2 rounded-full text-sm font-medium transition-colors"
                :class="
                  playbackRate === option
                    ? 'bg-[#FA2D48] text-white'
                    : 'bg-white/10 text-white/70 hover:bg-white/15'
                "
              >
                {{ option }}x
              </button>
            </div>
          </div>

          <!-- 分隔线 -->
          <div class="h-px bg-white/10 my-5"></div>

          <!-- 定时关闭 -->
          <div>
            <div class="flex items-center justify-between mb-3">
              <span class="text-sm font-medium text-white/80">
                {{ t('player.sleepTimer.title') }}
              </span>
              <span v-if="hasTimerActive" class="text-sm text-[#ff657b] font-medium">
                {{ timerStatusText }}
              </span>
            </div>

            <!-- 已激活状态 -->
            <div v-if="hasTimerActive" class="space-y-3">
              <div class="p-4 rounded-2xl bg-white/10 border border-white/10">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-3">
                    <i class="ri-timer-line text-[#ff657b] text-xl"></i>
                    <span class="text-[#ff657b]">
                      {{ timerDisplayText }}
                    </span>
                  </div>
                  <button
                    @click="cancelTimer"
                    class="px-3 py-1 rounded-full text-sm bg-red-500/20 text-red-400 hover:bg-red-500/30"
                  >
                    {{ t('player.sleepTimer.cancel') }}
                  </button>
                </div>
              </div>
            </div>

            <!-- 未激活状态 - 设置选项 -->
            <div v-else class="space-y-4">
              <!-- 按时间 -->
              <div>
                <p class="text-xs text-white/50 mb-2">
                  {{ t('player.sleepTimer.timeMode') }}
                </p>
                <div class="setting-options">
                  <button
                    v-for="minutes in [15, 30, 60, 90]"
                    :key="minutes"
                    @click="setTimeTimer(minutes)"
                    class="px-4 py-2 rounded-full text-sm font-medium bg-white/10 text-white/70 hover:bg-white/15"
                  >
                    {{ minutes }}{{ t('player.sleepTimer.minutes') }}
                  </button>
                </div>
                <!-- 自定义时间 -->
                <div class="flex items-center gap-2 mt-3">
                  <div class="flex items-center flex-1 bg-white/10 rounded-full overflow-hidden">
                    <button
                      @click="decreaseMinutes"
                      aria-label="减少分钟"
                      class="w-10 h-10 flex items-center justify-center text-white/70 hover:bg-white/10 active:bg-white/20"
                    >
                      <i class="ri-subtract-line text-lg"></i>
                    </button>
                    <input
                      v-model="customMinutes"
                      aria-label="自定义分钟"
                      type="text"
                      inputmode="numeric"
                      pattern="[0-9]*"
                      placeholder="分钟"
                      class="flex-1 px-2 py-2 text-sm text-center bg-transparent text-white/80 border-0 outline-none placeholder-white/40"
                      @input="handleMinutesInput"
                    />
                    <button
                      @click="increaseMinutes"
                      aria-label="增加分钟"
                      class="w-10 h-10 flex items-center justify-center text-white/70 hover:bg-white/10 active:bg-white/20"
                    >
                      <i class="ri-add-line text-lg"></i>
                    </button>
                  </div>
                  <button
                    @click="setCustomTimeTimer"
                    :disabled="!customMinutes || Number(customMinutes) < 1"
                    class="px-4 py-2 rounded-full text-sm font-medium bg-[#FA2D48] text-white disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {{ t('player.sleepTimer.set') }}
                  </button>
                </div>
              </div>

              <!-- 按歌曲数 -->
              <div>
                <p class="text-xs text-white/50 mb-2">
                  {{ t('player.sleepTimer.songsMode') }}
                </p>
                <div class="setting-options">
                  <button
                    v-for="songs in [1, 3, 5, 10]"
                    :key="songs"
                    @click="setSongsTimer(songs)"
                    class="px-4 py-2 rounded-full text-sm font-medium bg-white/10 text-white/70 hover:bg-white/15"
                  >
                    {{ songs }}{{ t('player.sleepTimer.songs') }}
                  </button>
                </div>
              </div>

              <!-- 播放列表结束 -->
              <button
                @click="setPlaylistEndTimer"
                class="w-full py-3 rounded-2xl text-sm font-medium bg-white/10 text-white/70 hover:bg-white/15"
              >
                {{ t('player.sleepTimer.playlistEnd') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { useDownload } from '@/hooks/useDownload';
import { useOverlayDialog } from '@/hooks/useOverlayDialog';
import { playbackReports, playbackReportText } from '@/services/playbackDiagnostics';
import { usePlayerStore } from '@/store/modules/player';
import { isAndroidApp } from '@/utils';

const { t } = useI18n();
const diagnosticText = computed(() => {
  void playbackReports.value;
  return playbackReportText();
});
const copyLabel = ref('复制诊断');
const copyDiagnostics = async () => {
  const text = playbackReportText();
  try {
    await navigator.clipboard.writeText(text);
    copyLabel.value = '已复制';
  } catch {
    const element = document.querySelector<HTMLTextAreaElement>('.playback-diagnostics textarea');
    if (element) {
      element.value = text;
      element.select();
    }
    copyLabel.value = '已选中，可长按复制';
  }
};
const playerStore = usePlayerStore();
const router = useRouter();
const { downloadMusic, isDownloading } = useDownload();
const openDownloads = () => {
  playerStore.setMusicFull(false);
  emit('update:visible', false);
  router.push('/downloads');
};
const { sleepTimer, playbackRate } = storeToRefs(playerStore);

// Props & Emits
const props = defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();
const settingsPanel = ref<HTMLElement | null>(null);
useOverlayDialog(
  () => props.visible,
  settingsPanel,
  () => emit('update:visible', false)
);

// 播放速度选项
const speedOptions = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

// 自定义时间
const customMinutes = ref<number | string>(30);

// 定时器相关
const refreshTrigger = ref(0);
let timerInterval: number | null = null;

const hasTimerActive = computed(() => playerStore.hasSleepTimerActive);

const timerStatusText = computed(() => {
  if (sleepTimer.value.type === 'time') return t('player.sleepTimer.timeMode');
  if (sleepTimer.value.type === 'songs') return t('player.sleepTimer.songsMode');
  if (sleepTimer.value.type === 'end') return t('player.sleepTimer.afterPlaylist');
  return '';
});

const timerDisplayText = computed(() => {
  void refreshTrigger.value;

  if (sleepTimer.value.type === 'time' && sleepTimer.value.endTime) {
    const remaining = Math.max(0, sleepTimer.value.endTime - Date.now());
    const totalSeconds = Math.floor(remaining / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  if (sleepTimer.value.type === 'songs') {
    return t('player.sleepTimer.songsRemaining', { count: sleepTimer.value.remainingSongs || 0 });
  }

  if (sleepTimer.value.type === 'end') {
    return t('player.sleepTimer.afterPlaylist');
  }

  return '';
});

// 方法
const close = () => {
  emit('update:visible', false);
};

// Restrict the dismiss gesture to the grip, keeping vertical scrolling native.
let drag: { id: number; start: number } | undefined;
function startDrag(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !settingsPanel.value) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, start: event.clientY };
  settingsPanel.value.classList.add('is-pulling');
}
function moveDrag(event: PointerEvent) {
  if (event.pointerId !== drag?.id) return;
  const offset = Math.max(0, event.clientY - drag.start);
  settingsPanel.value?.style.setProperty('--sheet-pull', `${offset}px`);
}
function finishDrag(event: PointerEvent) {
  if (event.pointerId !== drag?.id) return;
  const dismiss = event.type === 'pointerup' && event.clientY - drag.start >= 80;
  drag = undefined;
  settingsPanel.value?.classList.remove('is-pulling');
  settingsPanel.value?.style.removeProperty('--sheet-pull');
  if (dismiss) close();
}
watch(
  () => props.visible,
  () => {
    drag = undefined;
  }
);

const setSpeed = (speed: number) => {
  playerStore.setPlaybackRate(speed);
};

const setTimeTimer = (minutes: number) => {
  playerStore.setSleepTimerByTime(minutes);
};

const setCustomTimeTimer = () => {
  const minutes =
    typeof customMinutes.value === 'number'
      ? customMinutes.value
      : parseInt(String(customMinutes.value) || '0', 10);
  if (minutes >= 1) {
    playerStore.setSleepTimerByTime(minutes);
    customMinutes.value = 30;
  }
};

const increaseMinutes = () => {
  const current = Number(customMinutes.value) || 0;
  customMinutes.value = Math.min(300, current + 1);
};

const decreaseMinutes = () => {
  const current = Number(customMinutes.value) || 0;
  customMinutes.value = Math.max(1, current - 1);
};

const handleMinutesInput = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const value = input.value.replace(/[^0-9]/g, '');
  if (value) {
    customMinutes.value = Math.min(300, Math.max(1, parseInt(value, 10)));
  } else {
    customMinutes.value = '';
  }
};

const setSongsTimer = (songs: number) => {
  playerStore.setSleepTimerBySongs(songs);
};

const setPlaylistEndTimer = () => {
  playerStore.setSleepTimerAtPlaylistEnd();
};

const cancelTimer = () => {
  playerStore.clearSleepTimer();
};

// 定时刷新倒计时
const startTimerUpdate = () => {
  if (timerInterval) return;
  timerInterval = window.setInterval(() => {
    refreshTrigger.value = Date.now();
  }, 500);
};

const stopTimerUpdate = () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
};

watch(
  () => [hasTimerActive.value, sleepTimer.value.type],
  ([active, type]) => {
    if (active && type === 'time') {
      startTimerUpdate();
    } else {
      stopTimerUpdate();
    }
  },
  { immediate: true }
);

onMounted(() => {
  if (hasTimerActive.value && sleepTimer.value.type === 'time') {
    startTimerUpdate();
  }
});

onUnmounted(() => {
  stopTimerUpdate();
});
</script>

<style scoped>
.mobile-settings-panel {
  container-type: inline-size;
  transform: translateY(var(--sheet-pull, 0));
  transition: transform 380ms cubic-bezier(0.2, 1.24, 0.32, 1);
  width: min(512px, calc(100% - 24px));
  margin: 12px 12px calc(12px + var(--safe-area-inset-bottom, 0px));
  max-height: 85vh;
  max-height: min(
    85dvh,
    calc(100dvh - var(--safe-area-inset-top, 0px) - var(--safe-area-inset-bottom, 0px) - 24px)
  );
  border-radius: var(--radius-container, 32px);
  corner-shape: superellipse(2);
  overscroll-behavior: contain;
}
.mobile-settings-panel.is-pulling {
  transition: none;
}
.settings-grip {
  height: 44px;
  touch-action: none;
  cursor: grab;
}
.settings-grip:active {
  cursor: grabbing;
}
.setting-options {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.setting-options.playback-speeds {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}
.setting-options button {
  padding-inline: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
@container (max-width: 367px) {
  .setting-options.playback-speeds {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.mobile-settings-panel input {
  min-width: 0;
}
.mobile-settings-panel button {
  min-width: 44px;
}
.mobile-settings-panel button {
  transition:
    transform 260ms linear(0, 0.4, 0.8, 1.03, 1.01, 1),
    background-color 140ms ease;
}
.mobile-settings-panel button:active:not(:disabled) {
  transform: scale(0.96);
}
/* 弹窗动画 */
.settings-drawer-enter-active {
  transition: opacity 380ms cubic-bezier(0.2, 0.84, 0.32, 1);
}
.settings-drawer-leave-active {
  transition: opacity 200ms ease-in;
}
.settings-drawer-leave-active > div:last-child {
  transition: transform 200ms ease-in;
}

.settings-drawer-enter-from,
.settings-drawer-leave-to {
  opacity: 0;
}

.settings-drawer-enter-from > div:last-child {
  transform: translateY(24%) scale(0.97);
}
.settings-drawer-leave-to > div:last-child {
  transform: translateY(100%) scale(0.98);
}
@media (prefers-reduced-motion: reduce) {
  .settings-drawer-enter-active,
  .settings-drawer-leave-active,
  .settings-drawer-enter-active > div:last-child,
  .settings-drawer-leave-active > div:last-child,
  .mobile-settings-panel,
  .mobile-settings-panel button {
    transition: none;
  }
  .settings-drawer-enter-from > div:last-child,
  .settings-drawer-leave-to > div:last-child {
    transform: none;
  }
}
</style>

<style scoped>
.playback-diagnostics {
  margin: 0 0 24px;
  color: white;
}
.playback-diagnostics summary {
  min-height: 44px;
  padding: 12px;
  cursor: pointer;
}
.playback-diagnostics p {
  font-size: 12px;
  opacity: 0.7;
}
.playback-diagnostics button {
  padding: 8px 16px;
  margin: 12px 0;
  background: #ffffff15;
  border-radius: 24px;
}
.playback-diagnostics textarea {
  width: 100%;
  height: 160px;
  padding: 12px;
  background: #0003;
  border-radius: 16px;
  color: white;
  font: 12px monospace;
  resize: vertical;
}
:where(button) {
  min-height: 44px;
}
.mobile-download-options {
  display: flex;
  gap: 12px;
  margin-bottom: 24px;
}
.mobile-download-options button {
  flex: 1;
  min-height: 48px;
  border: 1px solid #ffffff20;
  border-radius: 24px;
  padding: 12px;
  background: #ffffff10;
  color: #fff;
}
.mobile-download-options button:disabled {
  opacity: 0.4;
}
.mobile-download-options button:active {
  transform: scale(0.96);
}
</style>
