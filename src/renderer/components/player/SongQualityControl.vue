<template>
  <n-popover
    v-if="manual"
    v-model:show="open"
    class="quality-panel"
    trigger="click"
    placement="top"
    :show-arrow="false"
    :z-index="9999999"
    raw
  >
    <template #trigger>
      <button
        ref="trigger"
        class="quality-trigger"
        aria-haspopup="listbox"
        :aria-controls="open ? listId : undefined"
        @keydown.down.prevent.stop="open = true"
        @keydown.up.prevent.stop="open = true"
        :aria-expanded="open"
        type="button"
        :disabled="!canChange"
        :aria-label="t('player.playBar.songQuality')"
        :title="t('player.playBar.songQuality')"
        @click.stop
      >
        {{ t('player.playBar.qualityShort') }}
      </button>
    </template>
    <div class="quality-menu" @click.stop>
      <div class="quality-title">{{ t('player.playBar.songQuality') }}</div>
      <div class="quality-hint" role="status">
        {{ t(busy ? 'player.playBar.qualityChanging' : 'player.playBar.songQualityHint') }}
      </div>
      <div
        ref="panel"
        :id="listId"
        class="quality-options"
        role="listbox"
        :aria-busy="busy"
        @keydown="onOptionKey"
        :aria-label="t('player.playBar.songQuality')"
      >
        <button
          v-for="item in options"
          :key="item.key"
          type="button"
          class="quality-option"
          :class="{ selected: selected === item.key }"
          role="option"
          tabindex="-1"
          :aria-disabled="busy"
          :aria-selected="selected === item.key"
          @click="selectQuality(item.key)"
        >
          <span>{{ item.label }}</span
          ><i v-if="selected === item.key" class="ri-check-line" aria-hidden="true" />
        </button>
      </div>
    </div>
  </n-popover>
  <n-popover
    v-else
    trigger="click"
    placement="top"
    :show-arrow="false"
    :flip="true"
    :animated="true"
    to="body"
    content-class="quality-popover"
    :content-style="{
      maxWidth: 'min(320px, calc(100vw - 32px))',
      maxHeight: 'calc(100dvh - 32px)',
      overflowY: 'auto'
    }"
    :z-index="9999999"
  >
    <template #trigger
      ><button
        type="button"
        class="quality-trigger"
        aria-label="自适应音质"
        :disabled="!song?.id"
        @click.stop
      >
        自适应
      </button></template
    >
    <div class="quality-menu">
      <div class="quality-title">自适应最高可用音质</div>
      <div class="quality-hint">
        按当前音源支持的音质从高到低尝试；无法解析或校验失败时自动降档，并继续尝试其他已启用音源。
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';
import { useMessage } from 'naive-ui';
import { computed, nextTick, ref, useId, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { switchCurrentSongQuality } from '@/services/playbackController';
import { getSongQuality, SONG_QUALITIES, type SongQuality } from '@/services/songQuality';
import type { SongResult } from '@/types/music';
import { isElectron } from '@/utils';

const props = defineProps<{ song: SongResult | null | undefined }>();
const { t } = useI18n();
const message = useMessage();
const open = ref(false);
const listId = useId();
const trigger = ref<HTMLButtonElement>();
const panel = ref<HTMLElement>();

// The teleported list is outside the player's tab order. Return to its
// trigger before allowing Tab to move to the next playback control.
const returnToTrigger = () => {
  open.value = false;
  trigger.value?.focus({ preventScroll: true });
};
const focusOption = (option?: HTMLElement | null) => {
  const list = panel.value;
  if (!open.value || !list || !option) return;
  option.focus({ preventScroll: true });
  const offset = option.offsetTop;
  const margin = Math.floor((list.clientHeight / option.offsetHeight - 1) / 2);
  list.scrollTop = offset - Math.max(0, margin) * option.offsetHeight;
};
const focusSelection = () => focusOption(panel.value?.querySelector<HTMLElement>('.selected'));
const onOptionKey = (event: KeyboardEvent) => {
  if (event.isComposing) return;
  if (event.key === 'Tab') {
    if (event.shiftKey) event.preventDefault();
    returnToTrigger();
    return;
  }
  const rows = Array.from(panel.value?.querySelectorAll<HTMLElement>('.quality-option') ?? []);
  const index = rows.indexOf(event.target as HTMLElement);
  if (index < 0) return;
  const destinations: Record<string, number> = {
    ArrowUp: Math.max(0, index - 1),
    ArrowDown: Math.min(rows.length - 1, index + 1),
    Home: 0,
    End: rows.length - 1
  };
  if (!(event.key in destinations)) return;
  event.preventDefault();
  event.stopPropagation();
  focusOption(rows[destinations[event.key]]);
};
useEventListener(
  window,
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || !open.value || event.isComposing) return;
    event.stopPropagation();
    returnToTrigger();
  },
  { capture: true }
);
const busy = ref(false);
let revision = 0;
const selected = ref<SongQuality | 'default'>('default');
// Keep adaptive-only sources and the Android player on their existing path.
const manual = computed(
  () =>
    isElectron &&
    (!props.song?.source || props.song.source === 'netease') &&
    !props.song?.musicFreeItem
);
const canChange = computed(
  () =>
    !!props.song?.id &&
    Number.isSafeInteger(Number(props.song.id)) &&
    Number(props.song.id) > 0 &&
    !props.song.isPodcast
);
watch(
  () => props.song?.id,
  (id) => {
    revision++;
    busy.value = false;
    open.value = false;
    selected.value = id ? (getSongQuality(id) ?? 'default') : 'default';
  },
  { immediate: true }
);
watch(open, (visible) => {
  if (visible && props.song?.id) selected.value = getSongQuality(props.song.id) ?? 'default';
});

watch([open, panel], focusSelection, { flush: 'post' });
const options = computed(() => [
  { key: 'default' as const, label: t('player.playBar.qualityDefault') },
  ...SONG_QUALITIES.map((key) => ({ key, label: t(`settings.playback.qualityOptions.${key}`) }))
]);
const selectQuality = async (key: SongQuality | 'default') => {
  if (busy.value || !canChange.value || key === selected.value) return;
  const request = ++revision;
  busy.value = true;
  const songId = props.song?.id;
  try {
    const ok = await switchCurrentSongQuality(key === 'default' ? null : key);
    if (request !== revision || props.song?.id !== songId) return;
    if (ok) selected.value = key;
    else message.error(t('player.playBar.qualityFailed'));
  } catch {
    if (request === revision && props.song?.id === songId)
      message.error(t('player.playBar.qualityFailed'));
  } finally {
    if (request === revision) {
      busy.value = false;
      await nextTick();
      if (panel.value?.contains(document.activeElement)) focusSelection();
    }
  }
};
</script>

<style scoped>
.quality-trigger {
  white-space: nowrap;
  min-width: 42px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #b7c9c2;
  border-radius: 7px;
  color: #315f55;
  background: transparent;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.quality-trigger:hover {
  background: #e5efeb;
}
.quality-trigger:focus-visible,
.quality-option:focus-visible {
  outline: 2px solid #4b8173;
  outline-offset: 2px;
}
.quality-option:focus-visible {
  outline-offset: -2px;
}
.quality-trigger:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.quality-menu {
  width: 220px;
  padding: 14px;
  border-radius: 12px;
  color: var(--text-primary, #20342e);
  background: var(--canvas, #fff);
  border: 1px solid var(--divider, #0002);
  box-shadow:
    inset 0 1px 0 #ffffff38,
    0 10px 30px #0002;
}
@supports (backdrop-filter: blur(1px)) {
  html:not([data-reduce-transparency]) .quality-panel .quality-menu {
    background: color-mix(in srgb, var(--canvas, #fff) 88%, transparent);
    backdrop-filter: blur(18px) saturate(135%);
  }
}
.quality-title {
  font-size: 14px;
  font-weight: 700;
}
.quality-hint {
  color: #485c54;
  min-height: 2.9em;
  font-size: 12px;
  margin-top: 5px;
  line-height: 1.45;
}
.quality-options {
  position: relative;
  --row-height: 34px;
  max-height: min(374px, calc(100vh - 295px));
  max-height: round(down, calc(100vh - 295px), var(--row-height));
  min-height: 102px;
  scroll-snap-type: y mandatory;
  overscroll-behavior: contain;
  overflow-y: auto;
  margin-top: 10px;
}
@media (max-height: 670px) {
  .quality-options {
    --row-height: 30px;
  }
}
.quality-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: var(--row-height);
  scroll-snap-align: start;
  padding: 6px 9px;
  border: 0;
  border-radius: 6px;
  text-align: left;
  background: transparent;
  color: inherit;
  font-size: 13px;
  cursor: pointer;
}
.quality-option:hover:not(.selected) {
  background: rgb(93 130 118 / 13%);
}
.quality-option.selected {
  background: #dcece6;
  font-weight: 600;
  color: #315f55;
}
.quality-option[aria-disabled='true'] {
  opacity: 0.55;
  cursor: wait;
}
.dark .quality-menu {
  background: var(--canvas, #1d2422);
  color: #f2f7f4;
}
.dark .quality-hint {
  color: #c1d2cb;
}
.dark .quality-option.selected {
  background: #385148;
  color: #eef9f3;
}
.dark .quality-trigger {
  color: #b5d5c8;
  border-color: #516e62;
}
</style>
