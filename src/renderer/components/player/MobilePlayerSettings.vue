<template>
  <!-- Stay inside the player's focus scope; body teleport lets its drawer steal focus. -->
  <Transition name="miuix-popup">
    <div
      v-if="visible"
      class="bg-black/50 fixed inset-0 z-[99999] flex items-end justify-center"
      @click.self="close"
    >
      <div
        ref="settingsPanel"
        role="dialog"
        aria-modal="true"
        :aria-label="t('player.settings.title')"
        tabindex="-1"
        class="mobile-settings-panel miuix-sheet player-options relative overflow-hidden flex flex-col"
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

        <header>
          <h2>{{ t('player.settings.title') }}</h2>
          <miuix-icon-button @click="close" aria-label="关闭播放设置"
            ><i class="ri-close-line"
          /></miuix-icon-button>
        </header>
        <div class="settings-content">
          <section>
            <h3><i class="ri-speed-up-line" />{{ t('player.settings.playbackSpeed') }}</h3>
            <div class="setting-options playback-speeds">
              <miuix-button
                v-for="option in speedOptions"
                :key="option"
                :aria-pressed="playbackRate === option"
                @click="setSpeed(option)"
                >{{ option }}x</miuix-button
              >
            </div>
          </section>
          <section ref="timerSection">
            <h3><i class="ri-timer-line" />{{ t('player.sleepTimer.title') }}</h3>
            <div v-if="hasTimerActive" class="timer-running option-reveal">
              <div>
                <small v-if="sleepTimer.type !== 'end'">{{ timerStatusText }}</small
                ><strong>{{ timerDisplayText }}</strong>
              </div>
              <miuix-button @click="cancelTimer">{{ t('player.sleepTimer.cancel') }}</miuix-button>
            </div>
            <div v-else class="timer-options">
              <segmented-tabs
                v-model="timerMode"
                :aria-label="t('player.sleepTimer.title')"
                :options="timerModes"
              />
              <div v-if="timerMode === 'time'" class="option-reveal">
                <div class="setting-options">
                  <miuix-button
                    v-for="minutes in [15, 30, 60, 90]"
                    :key="minutes"
                    @click="setTimeTimer(minutes)"
                    >{{ minutes }}{{ t('player.sleepTimer.minutes') }}</miuix-button
                  >
                </div>
                <div class="custom-timer">
                  <miuix-icon-button
                    aria-label="减少分钟"
                    :disabled="Number(customMinutes) <= 1"
                    @click="decreaseMinutes"
                    ><i class="ri-subtract-line"
                  /></miuix-icon-button>
                  <label
                    ><input
                      inputmode="numeric"
                      aria-label="自定义分钟"
                      :value="customMinutes"
                      @input="handleMinutesInput"
                      @keydown.enter.prevent="setCustomTimeTimer"
                    />{{ t('player.sleepTimer.minutes') }}</label
                  >
                  <miuix-icon-button
                    aria-label="增加分钟"
                    :disabled="Number(customMinutes) >= 300"
                    @click="increaseMinutes"
                    ><i class="ri-add-line"
                  /></miuix-icon-button>
                  <miuix-button
                    type="primary"
                    :disabled="!customMinutes"
                    @click="setCustomTimeTimer"
                    >{{ t('player.sleepTimer.set') }}</miuix-button
                  >
                </div>
              </div>
              <div v-else class="setting-options option-reveal">
                <miuix-button
                  v-for="songs in [1, 3, 5, 10]"
                  :key="songs"
                  @click="setSongsTimer(songs)"
                  >{{ songs }}{{ t('player.sleepTimer.songs') }}</miuix-button
                >
              </div>
              <miuix-button class="playlist-end" @click="setPlaylistEndTimer"
                ><i class="ri-play-list-2-line" />{{
                  t('player.sleepTimer.playlistEnd')
                }}</miuix-button
              >
            </div>
          </section>
          <section>
            <div v-if="isAndroidApp" class="mobile-download-options">
              <miuix-button
                :disabled="
                  isDownloading ||
                  !playerStore.playMusic.id ||
                  playerStore.playMusic.source === 'local'
                "
                @click="downloadMusic(playerStore.playMusic)"
              >
                <i class="ri-download-line" />
                {{ isDownloading ? '正在解析下载地址…' : '下载音乐' }}
              </miuix-button>
              <miuix-button @click="openDownloads"
                ><i class="ri-folder-music-line" /> 下载管理</miuix-button
              >
            </div>
            <details class="playback-diagnostics">
              <summary>播放诊断</summary>
              <p>记录最近五次点播的取源、缓冲时间，不含音频地址或账号凭据。</p>
              <miuix-button @click="copyDiagnostics">{{ copyLabel }}</miuix-button>
              <textarea aria-label="播放诊断内容" readonly :value="diagnosticText" />
            </details>
          </section>
        </div>
      </div></div
  ></Transition>
</template>
<script setup lang="ts">
import { MiuixButton, MiuixIconButton } from 'miuix-vue';
import { storeToRefs } from 'pinia';
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import SegmentedTabs from '@/components/common/SegmentedTabs.vue';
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
const timerSection = ref<HTMLElement | null>(null);
const timerMode = ref('time');
const timerModes = computed(() => [
  { value: 'time', label: t('player.sleepTimer.timeMode') },
  { value: 'songs', label: t('player.sleepTimer.songsMode') }
]);
const customMinutes = ref<number | string>(30);

// 定时器相关
const refreshTrigger = ref(0);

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
  if (dismiss) close();
  else settingsPanel.value?.style.removeProperty('--sheet-pull');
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
  input.value = String(customMinutes.value);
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

watch(
  () => props.visible && hasTimerActive.value && sleepTimer.value.type === 'time',
  (running, _, onCleanup) => {
    if (!running) return;
    refreshTrigger.value = Date.now();
    const interval = window.setInterval(() => {
      refreshTrigger.value = Date.now();
    }, 1000);
    onCleanup(() => window.clearInterval(interval));
  },
  { immediate: true }
);
// Animate the change in sheet height without displacing the drag transform.
watch([timerMode, hasTimerActive], async (_, __, onCleanup) => {
  const section = timerSection.value;
  if (!section || !props.visible || document.documentElement.hasAttribute('data-reduce-motion'))
    return;
  const height = section.offsetHeight;
  let animation: Animation | undefined;
  let cancelled = false;
  onCleanup(() => {
    cancelled = true;
    animation?.cancel();
  });
  await nextTick();
  if (cancelled || !section.isConnected || height === section.offsetHeight) return;
  animation = section.animate(
    [
      { height: height + 'px', overflow: 'clip' },
      { height: section.offsetHeight + 'px', overflow: 'clip' }
    ],
    { duration: 260, easing: 'cubic-bezier(.2,.82,.28,1)' }
  );
});
watch(
  hasTimerActive,
  (active) => {
    const panel = settingsPanel.value;
    if (!panel || !props.visible || document.activeElement !== document.body) return;
    panel
      .querySelector<HTMLElement>(active ? '.timer-running button' : '[aria-selected="true"]')
      ?.focus({ preventScroll: true });
  },
  { flush: 'post' }
);
</script>

<style scoped>
.mobile-settings-panel {
  background: #202126;
  color: #fafafa;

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
  corner-shape: var(--corner-surface);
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

header,
h3,
.timer-running {
  display: flex;
  align-items: center;
  gap: 9px;
}
header,
.timer-running {
  justify-content: space-between;
}
header {
  margin: -6px 20px 0;
}
h2 {
  font-size: 21px;
  font-weight: 650;
}
h3 {
  margin-bottom: 12px;
  font-size: 16px;
  font-weight: 600;
}
h3 i,
.playlist-end i,
.mobile-download-options i {
  font-size: 19px;
}
.settings-content {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 18px 12px;
}
section {
  padding: 18px 0;
}
section + section {
  border-top: 1px solid #ffffff16;
}
section:last-child {
  padding-bottom: 0;
}
.mobile-settings-panel button {
  min-width: 44px;
  min-height: 44px;
}
.mobile-settings-panel .m-icon-button {
  width: 44px;
  height: 44px;
  font-size: 21px;
  color: #fafafa;
  background: var(--option-fill);
}
.mobile-settings-panel .m-button {
  padding-inline: 6px;
}
.setting-options .m-button {
  padding-inline: 1px;
}
.custom-timer,
.mobile-download-options {
  display: grid;
  grid-template-columns: 44px 1fr 44px minmax(62px, 25%);
  gap: 10px;
}
.custom-timer,
.playlist-end,
.segmented-tabs + div .setting-options,
.segmented-tabs + .setting-options {
  margin-top: 12px;
}
.custom-timer label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 13px;
  color: #ffffffb8;
  background: var(--option-fill);
  border-radius: 14px;
  min-width: 0;
}
.custom-timer input {
  width: 3ch;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: transparent;
  text-align: center;
  color: white;
}
.custom-timer label:focus-within {
  outline: 2px solid var(--option-highlight);
}
.custom-timer input:focus {
  outline: none;
}
.playlist-end {
  width: 100%;
}
.timer-running {
  padding: 8px 0;
}
.timer-running small {
  display: block;
  color: #fff9;
}
.timer-running strong {
  font-size: 22px;
  color: var(--option-highlight);
  font-variant-numeric: tabular-nums;
}
.timer-running .m-button {
  padding-inline: 16px;
}
.mobile-download-options {
  grid-template-columns: 1fr 1fr;
  margin-bottom: 6px;
}
.playback-diagnostics summary {
  min-height: 44px;
  padding: 12px 4px;
  cursor: pointer;
  font-size: 13px;
  color: #ffffffb8;
}
.playback-diagnostics p {
  font-size: 13px;
  color: #ffffffb8;
}
.playback-diagnostics .m-button {
  margin: 12px 0;
  padding-inline: 16px;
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
@container (max-width:340px) {
  .settings-content {
    padding-inline: 14px;
  }
  .custom-timer {
    gap: 7px;
  }
}
</style>
