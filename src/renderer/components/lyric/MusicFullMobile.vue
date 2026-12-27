<template>
  <component
    :is="isAndroidApp ? AndroidPlayerSurface : NDrawer"
    v-model:show="isVisible"
    @opened="expanded = true"
    class="mobile-now-playing-drawer"
    v-bind="
      isAndroidApp
        ? {}
        : { height: '100%', placement: 'bottom' as const, to: '#layout-main', zIndex: 9998 }
    "
    :style="{
      background: targetBackground,
      '--lyric-shadow': config.theme === 'light' ? '#fff' : '#101116'
    }"
  >
    <div
      id="mobile-drawer-target"
      v-memo="[
        isAndroidApp && !isVisible ? null : {},
        playMusic.id,
        displayedUrl,
        coverPalette,
        previewCenter,
        lrcArray,
        isLandscape,
        config.mobileCoverStyle
      ]"
      :class="[
        config.theme,
        `cover-style-${config.mobileCoverStyle}`,
        { 'is-landscape': isLandscape },
        { 'is-scrubbing': isAndroidApp && isProgressDragging },
        { 'is-dark': isDark }
      ]"
    >
      <div
        v-if="isAndroidApp || config.theme !== 'light'"
        class="mobile-atmosphere"
        :class="{ 'artwork-atmosphere': isAndroidApp }"
        :style="mobileAtmosphereStyle"
        aria-hidden="true"
      >
        <canvas
          v-if="isAndroidApp"
          ref="atmosphereLight"
          width="128"
          height="128"
          class="artwork-atmosphere-light"
          aria-hidden="true"
        />
      </div>
      <transition name="fade">
        <lyric-particles
          v-if="
            isVisible &&
            (!isAndroidApp || expanded) &&
            (showFullLyrics || isLandscape) &&
            !config.hideLyrics
          "
          ref="particles"
          :src="displayedUrl || coverUrl"
          :playing="play"
          :light="config.theme === 'light'"
        />
      </transition>
      <transition name="cover-cue">
        <div
          v-if="swipeCue"
          class="swipe-cue"
          :class="{ armed: swipeArmed }"
          :style="{ top: cueTop + 'px', left: cueLeft + 'px' }"
          role="status"
        >
          <img v-if="swipeCue.image" :src="getImgUrl(swipeCue.image, '120y120')" alt="" />
          <i v-else :class="swipeStep === 1 ? 'ri-skip-forward-fill' : 'ri-skip-back-fill'" />
          <span
            ><small>{{ swipeCue.label }}</small
            ><strong>{{ swipeCue.title }}</strong></span
          >
          <i v-if="swipeArmed" class="ri-check-line" aria-hidden="true" />
        </div>
      </transition>
      <top-edge-blur
        v-if="!isLandscape && !showFullLyrics && config.mobileCoverStyle === 'full'"
        class="cover-top-edge"
      />
      <!-- 顶部控制按钮 -->
      <miuix-icon-button
        class="control-btn left-5"
        :aria-label="showFullLyrics ? '退出纯歌词' : '收起播放页面'"
        :class="{ 'pure-mode': config.pureModeEnabled || showFullLyrics }"
        @click="showFullLyrics ? closeFullLyrics() : closeMusicFull()"
      >
        <i class="ri-arrow-down-s-line" aria-hidden="true"></i>
      </miuix-icon-button>

      <miuix-button
        v-if="hasSleepTimerActive"
        class="control-btn timer-shortcut"
        :aria-label="t('player.sleepTimer.title') + ' ' + sleepTimerDisplayText"
        @click="showPlayerSettings = true"
      >
        <i class="ri-timer-line" />{{ sleepTimerDisplayText }}</miuix-button
      >
      <miuix-icon-button
        class="control-btn right-5"
        :class="{ 'pure-mode': config.pureModeEnabled || showFullLyrics }"
        aria-label="播放设置"
        @click="showPlayerSettings = true"
        ><i class="ri-more-2-fill"
      /></miuix-icon-button>

      <mobile-player-settings v-model:visible="showPlayerSettings" />

      <!-- 全屏歌词页面 - 竖屏模式下 -->
      <transition name="fade">
        <div v-if="showFullLyrics && !isLandscape" class="fullscreen-lyrics" :class="config.theme">
          <div class="fullscreen-header" :class="{ 'with-timer': hasSleepTimerActive }">
            <div class="song-title">{{ playMusic.name }}</div>
            <div class="artist-name">
              <span v-for="(item, index) in artistList" :key="index">
                {{ item.name }}{{ index < artistList.length - 1 ? ' / ' : '' }}
              </span>
            </div>
          </div>

          <div
            ref="lyricsScrollerRef"
            v-memo="[lrcArray, nowIndex, config.showTranslation, textColors]"
            class="lyrics-scroller"
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd"
            @touchcancel="handleTouchEnd"
            @scroll="handleScroll"
          >
            <div class="lyrics-padding-top"></div>
            <!-- 无时间戳歌词提示 -->
            <div v-if="!supportAutoScroll" class="lyric-line no-scroll-tip">
              <span>{{ t('player.lrc.noAutoScroll') }}</span>
            </div>
            <div
              v-for="(item, index) in lrcArray"
              v-memo="[item, index === nowIndex, config.showTranslation, textColors]"
              :key="index"
              :id="`lyric-line-${index}`"
              class="lyric-line"
              :class="{
                'now-text': index === nowIndex,
                'hover-text': item.text && item.startTime !== -1
              }"
              @click="!touchMoved && item.startTime !== -1 ? setAudioTime(index) : null"
            >
              <!-- 逐字歌词显示 -->
              <div
                v-if="
                  (!isAndroidApp || index === nowIndex) &&
                  item.hasWordByWord &&
                  item.words &&
                  item.words.length > 0
                "
                class="word-by-word-lyric"
              >
                <template v-for="(word, wordIndex) in item.words" :key="wordIndex">
                  <span class="lyric-word" :style="getWordStyle(index)"> {{ word.text }} </span
                  ><span class="lyric-space" v-if="word.space">&nbsp;</span></template
                >
              </div>
              <!-- 普通歌词显示 -->
              <span v-else :style="getLrcStyle(index)">{{ item.text }}</span>
              <div v-if="config.showTranslation && item.trText" class="translation">
                {{ item.trText }}
              </div>
            </div>
            <div class="lyrics-padding-bottom"></div>
          </div>
        </div>
      </transition>

      <!-- 主要内容区域 - 竖屏模式下的普通布局 -->
      <transition name="fade">
        <div v-if="!showFullLyrics && !isLandscape" class="ios-layout-container">
          <!-- 封面区域 -->
          <artwork-deck
            :full="config.mobileCoverStyle === 'full'"
            :direction="swipeStep"
            :enabled="
              isAndroidApp && deckTrack === playMusic.picUrl && config.mobileCoverStyle !== 'record'
            "
          >
            <div
              class="cover-container"
              role="button"
              tabindex="0"
              aria-label="切换封面样式"
              @keydown.enter.prevent="cycleCoverStyle"
              @keydown.space.prevent="cycleCoverStyle"
              :class="{
                'record-style': config.mobileCoverStyle === 'record',
                'square-style': config.mobileCoverStyle === 'square',
                'full-style': config.mobileCoverStyle === 'full',
                paused: !play
              }"
              v-on="coverEvents"
              :aria-description="
                isAndroidApp ? '左滑下一首，右滑上一首，下拉收起播放页' : undefined
              "
            >
              <div class="img-wrapper">
                <n-image
                  ref="PicImgRef"
                  :src="isAndroidApp ? displayedUrl : coverUrl"
                  preview-disabled
                  class="cover-image"
                  :class="{ 'full-blend': config.mobileCoverStyle === 'full' }"
                />
              </div>
            </div>
          </artwork-deck>

          <div class="px-2 flex-1 flex flex-col justify-around w-[85%]">
            <!-- 歌曲信息 -->
            <div class="song-info">
              <div class="song-title-container">
                <h1 :key="playMusic.id" class="song-title">{{ playMusic.name }}</h1>
              </div>
              <p class="song-artist">
                <span
                  v-for="(item, index) in artistList"
                  :key="index"
                  class="artist-name"
                  @click="handleArtistClick(item.id)"
                >
                  {{ item.name }}
                  {{ index < artistList.length - 1 ? ' / ' : '' }}
                </span>
              </p>
              <miuix-icon-button
                v-if="!config.hideLyrics"
                class="lyrics-expand"
                @click="showFullLyricScreen"
                aria-label="打开纯歌词页面"
              >
                <i class="ri-chat-quote-line" aria-hidden="true" />
              </miuix-icon-button>
              <miuix-icon-button
                class="favorite-icon"
                :aria-pressed="isFavorite"
                :aria-label="isFavorite ? '取消喜欢' : '喜欢歌曲'"
                @click="toggleFavorite"
              >
                <i :class="isFavorite ? 'ri-heart-3-fill favorite' : 'ri-heart-3-line'"></i>
              </miuix-icon-button>
            </div>

            <!-- 歌词区域 -->
            <div class="lyrics-container" v-if="!config.hideLyrics">
              <div
                v-if="lrcArray.length > 0"
                ref="lyricsScrollerRef"
                v-memo="[compactLines, nowIndex, config.showTranslation, textColors]"
                class="lyrics-wrapper"
                @wheel.passive="expandLyrics"
                @touchstart.passive="handleTouchStart"
                @touchmove.passive="handleTouchMove"
                @touchend="handleTouchEnd"
                @touchcancel="handleTouchEnd"
                @scroll.passive="handleScroll"
              >
                <div
                  v-for="{ line, idx } in compactLines"
                  v-memo="[line, idx === nowIndex, config.showTranslation, textColors]"
                  :key="idx"
                  :id="`lyric-line-${idx}`"
                  class="lyric-line"
                  :class="{ 'now-text': idx === nowIndex }"
                  @click="!touchMoved && setAudioTime(idx)"
                >
                  <!-- 逐字歌词显示 -->
                  <div
                    v-if="
                      (!isAndroidApp || idx === nowIndex) &&
                      line.hasWordByWord &&
                      line.words &&
                      line.words.length > 0
                    "
                    class="word-by-word-lyric"
                  >
                    <template v-for="(word, wordIndex) in line.words" :key="wordIndex">
                      <span class="lyric-word" :style="getWordStyle(idx)"> {{ word.text }}</span
                      ><span v-if="word.space">&nbsp;</span></template
                    >
                  </div>
                  <!-- 普通歌词显示 -->
                  <span v-else :style="getLrcStyle(idx)">{{ line.text }}</span>
                  <div v-if="config.showTranslation && line.trText" class="translation">
                    {{ line.trText }}
                  </div>
                </div>
              </div>
              <div v-else class="no-lyrics">
                {{ t('player.lrc.noLrc') }}
              </div>
            </div>
          </div>
        </div>
      </transition>

      <!-- 横屏模式布局 -->
      <div
        v-if="isLandscape"
        class="landscape-layout"
        :class="{ 'split-player': isAndroidApp, 'controls-hidden': quietLandscape }"
        @pointerdown.capture="wakeLandscape"
        @pointerup.capture="wakeLandscape"
        @pointercancel.capture="wakeLandscape"
        @keydown.capture="wakeLandscape"
        @click.capture="guardWakeTap"
      >
        <!-- 左侧封面和进度条 -->
        <div class="landscape-left-section">
          <artwork-deck
            :full="false"
            :direction="swipeStep"
            :enabled="
              isAndroidApp && deckTrack === playMusic.picUrl && config.mobileCoverStyle !== 'record'
            "
          >
            <div
              class="landscape-cover-container cover-container"
              role="button"
              tabindex="0"
              aria-label="切换封面样式"
              @keydown.enter.prevent="cycleCoverStyle"
              @keydown.space.prevent="cycleCoverStyle"
              :class="{
                'record-style': config.mobileCoverStyle === 'record',
                'square-style': config.mobileCoverStyle === 'square',
                'full-style': config.mobileCoverStyle === 'full',
                paused: !play
              }"
              v-on="coverEvents"
              :aria-description="
                isAndroidApp ? '左滑下一首，右滑上一首，下拉收起播放页' : undefined
              "
            >
              <div class="img-wrapper">
                <n-image
                  :src="isAndroidApp ? displayedUrl : coverUrl"
                  :lazy="!isAndroidApp"
                  preview-disabled
                  class="cover-image"
                  :class="{ 'full-blend': config.mobileCoverStyle === 'full' }"
                />
              </div>
            </div>
          </artwork-deck>

          <!-- 左侧进度条 -->
          <div class="landscape-progress-container">
            <div class="time-info">
              <span class="current-time">{{ secondToMinute(progressDisplayTime) }}</span>
              <span v-if="scrubLine" class="scrub-line" aria-hidden="true">{{ scrubLine }}</span>
              <span class="total-time">{{ secondToMinute(allTime) }}</span>
            </div>
            <div
              class="apple-style-progress"
              :class="{ scrubbing: isAndroidApp && isProgressDragging }"
              role="slider"
              tabindex="0"
              :aria-label="t('player.playbackPosition')"
              :aria-valuemin="0"
              :aria-valuemax="Math.round(scrubDuration)"
              :aria-valuenow="Math.round(progressDisplayTime)"
              :aria-valuetext="scrubValueText"
              @pointerdown="handleProgressPointerDown"
              @pointermove="handleProgressPointerMove"
              @pointerup="handleProgressPointerUp"
              @pointercancel="handleProgressPointerCancel"
              @lostpointercapture="handleProgressPointerCancel"
              @keydown="handleProgressKeyDown"
              @click.stop
            >
              <div class="progress-track">
                <div
                  class="progress-fill"
                  :style="{ transform: 'scaleX(' + scrubPercentage / 100 + ')' }"
                ></div>
                <div
                  class="progress-cursor"
                  :style="{ transform: 'translate3d(' + scrubPercentage + '%,0,0)' }"
                >
                  <div class="progress-thumb" :class="{ active: isProgressDragging }"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 右侧歌词区域 -->
        <div class="landscape-lyrics-section">
          <!-- 歌曲信息放置在顶部 -->
          <div class="landscape-song-info">
            <div class="flex flex-col flex-1">
              <h1 class="song-title">{{ playMusic.name }}</h1>
              <p class="song-artist">
                <span
                  v-for="(item, index) in artistList"
                  :key="index"
                  class="artist-name"
                  @click="handleArtistClick(item.id)"
                >
                  {{ item.name }}{{ index < artistList.length - 1 ? ' / ' : '' }}
                </span>
              </p>
            </div>
            <miuix-icon-button
              class="favorite-icon landscape"
              :aria-pressed="isFavorite"
              :aria-label="isFavorite ? '取消喜欢' : '喜欢歌曲'"
              @click="toggleFavorite"
            >
              <i :class="isFavorite ? 'ri-heart-3-fill favorite' : 'ri-heart-3-line'"></i>
            </miuix-icon-button>
          </div>

          <!-- 歌词滚动区域 -->
          <div
            ref="landscapeLyricsRef"
            v-memo="[lrcArray, nowIndex, config.showTranslation, textColors]"
            class="landscape-lyrics-scroller"
            @touchstart="handleTouchStart"
            @touchmove="handleTouchMove"
            @touchend="handleTouchEnd"
            @touchcancel="handleTouchEnd"
            @scroll="handleScroll"
          >
            <div class="lyrics-padding-top"></div>
            <!-- 无时间戳歌词提示 -->
            <div v-if="!supportAutoScroll" class="lyric-line no-scroll-tip">
              <span>{{ t('player.lrc.noAutoScroll') }}</span>
            </div>
            <div
              v-for="(item, index) in lrcArray"
              v-memo="[item, index === nowIndex, config.showTranslation, textColors]"
              :key="index"
              :id="`landscape-lyric-line-${index}`"
              class="lyric-line"
              :class="{
                'now-text': index === nowIndex,
                'hover-text': item.text && item.startTime !== -1
              }"
              @click="!touchMoved && item.startTime !== -1 ? setAudioTime(index) : null"
            >
              <!-- 逐字歌词显示 -->
              <div
                v-if="
                  (!isAndroidApp || index === nowIndex) &&
                  item.hasWordByWord &&
                  item.words &&
                  item.words.length > 0
                "
                class="word-by-word-lyric"
              >
                <template v-for="(word, wordIndex) in item.words" :key="wordIndex">
                  <span class="lyric-word" :style="getWordStyle(index)"> {{ word.text }} </span
                  ><span class="lyric-space" v-if="word.space">&nbsp;</span></template
                >
              </div>
              <!-- 普通歌词显示 -->
              <span v-else :style="getLrcStyle(index)">{{ item.text }}</span>
              <div v-if="config.showTranslation && item.trText" class="translation">
                {{ item.trText }}
              </div>
            </div>
            <div class="lyrics-padding-bottom"></div>
          </div>

          <!-- 右下角控制按钮 -->
          <p v-if="pendingLabel" class="playback-pending" role="status">{{ pendingLabel }}</p>
          <div class="landscape-main-controls">
            <miuix-icon-button
              v-if="isAndroidApp"
              class="side-button"
              :aria-label="`切换播放顺序 · ${playModeText}`"
              @click="togglePlayMode"
            >
              <i :key="playModeIcon" :class="playModeIcon" />
            </miuix-icon-button>
            <miuix-icon-button class="main-button prev" aria-label="上一首" @click="prevSong">
              <i class="ri-skip-back-fill"></i>
            </miuix-icon-button>
            <miuix-icon-button
              class="main-button play-pause"
              :aria-label="playControlLabel"
              @click="playMusicEvent"
            >
              <i :key="playIcon" :class="playIcon"></i>
            </miuix-icon-button>
            <miuix-icon-button class="main-button next" aria-label="下一首" @click="nextSong">
              <i class="ri-skip-forward-fill"></i>
            </miuix-icon-button>
            <miuix-icon-button
              v-if="isAndroidApp"
              class="side-button"
              aria-label="播放队列"
              @click="showPlaylist"
            >
              <i class="iconfont icon-list" />
            </miuix-icon-button>
          </div>
        </div>
      </div>

      <!-- 竖屏模式的控制区域 -->
      <div
        v-if="!isLandscape"
        class="unified-controls"
        :class="{ 'fullscreen-mode': showFullLyrics }"
      >
        <p v-if="pendingLabel" class="playback-pending mobile-playback-pending" role="status">
          {{ pendingLabel }}
        </p>
        <!-- 进度条 (苹果风格) -->
        <div class="progress-container">
          <div class="time-info">
            <span class="current-time">{{ secondToMinute(progressDisplayTime) }}</span>
            <span v-if="scrubLine" class="scrub-line" aria-hidden="true">{{ scrubLine }}</span>
            <span class="total-time">{{ secondToMinute(allTime) }}</span>
          </div>
          <div
            class="apple-style-progress"
            :class="{ scrubbing: isAndroidApp && isProgressDragging }"
            role="slider"
            tabindex="0"
            :aria-label="t('player.playbackPosition')"
            :aria-valuemin="0"
            :aria-valuemax="Math.round(scrubDuration)"
            :aria-valuenow="Math.round(progressDisplayTime)"
            :aria-valuetext="scrubValueText"
            @pointerdown="handleProgressPointerDown"
            @pointermove="handleProgressPointerMove"
            @pointerup="handleProgressPointerUp"
            @pointercancel="handleProgressPointerCancel"
            @lostpointercapture="handleProgressPointerCancel"
            @keydown="handleProgressKeyDown"
            @click.stop
          >
            <div class="progress-track">
              <div
                class="progress-fill"
                :style="{ transform: 'scaleX(' + scrubPercentage / 100 + ')' }"
              ></div>
              <div
                class="progress-cursor"
                :style="{ transform: 'translate3d(' + scrubPercentage + '%,0,0)' }"
              >
                <div class="progress-thumb" :class="{ active: isProgressDragging }"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- 控制按钮 -->
        <div class="control-buttons">
          <miuix-icon-button
            class="side-button"
            :aria-label="`切换播放顺序 · ${playModeText}`"
            @click="togglePlayMode"
          >
            <i
              :key="playModeIcon"
              :class="[playModeIcon, { 'intelligence-active': playMode === 3 }]"
            ></i>
          </miuix-icon-button>
          <miuix-icon-button class="main-button prev" aria-label="上一首" @click="prevSong">
            <i class="ri-skip-back-fill"></i>
          </miuix-icon-button>
          <miuix-icon-button
            class="main-button play-pause"
            :aria-label="playControlLabel"
            @click="playMusicEvent"
          >
            <i :key="playIcon" :class="playIcon"></i>
          </miuix-icon-button>
          <miuix-icon-button class="main-button next" aria-label="下一首" @click="nextSong">
            <i class="ri-skip-forward-fill"></i>
          </miuix-icon-button>
          <miuix-icon-button class="side-button" aria-label="播放队列" @click="showPlaylist">
            <i class="iconfont icon-list"></i>
          </miuix-icon-button>
        </div>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import { useWindowSize } from '@vueuse/core';
import { MiuixButton, MiuixIconButton } from 'miuix-vue';
import { NDrawer } from 'naive-ui';
import tinycolor from 'tinycolor2';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import TopEdgeBlur from '@/components/common/TopEdgeBlur.vue';
import LyricParticles from '@/components/lyric/LyricParticles.vue';
import AndroidPlayerSurface from '@/components/player/AndroidPlayerSurface.vue';
import ArtworkDeck from '@/components/player/ArtworkDeck.vue';
import MobilePlayerSettings from '@/components/player/MobilePlayerSettings.vue';
import {
  allTime,
  correctionTime,
  getLrcIndex,
  lrcArray,
  lrcTimeArray,
  nowIndex,
  nowTime,
  setAudioTime,
  textColors
} from '@/hooks/MusicHook';
import { useAndroidCoverGesture } from '@/hooks/useAndroidCoverGesture';
import { useArtist } from '@/hooks/useArtist';
import { useLyricBackground } from '@/hooks/useLyricBackground';
import { usePlaybackControl } from '@/hooks/usePlaybackControl';
import { usePlaybackScrub } from '@/hooks/usePlaybackScrub';
import { usePlayMode } from '@/hooks/usePlayMode';
import { audioService } from '@/services/audioService';
import { registerOverlay } from '@/services/overlayStack';
import { usePlayerStore } from '@/store/modules/player';
import { DEFAULT_LYRIC_CONFIG, LyricConfig } from '@/types/lyric';
import type { Artist, SongResult } from '@/types/music';
import { getImgUrl, isAndroidApp, secondToMinute } from '@/utils';
import { playFavoriteFeedback } from '@/utils/favoriteFeedback';
import { getArtworkAtmosphereColors, getTextColors } from '@/utils/linearColor';
import { motion, stepLyricSpring } from '@/utils/liquidSpring';
import { LYRIC_CONFIG_CHANGE_EVENT, readLyricConfig } from '@/utils/lyricConfig';
import { showBottomToast } from '@/utils/shortcutToast';

const { t } = useI18n();
const playerStore = usePlayerStore();
const playMusic = computed(() => playerStore.playMusic as SongResult);
const artistList = computed(
  () => (playerStore.playMusic?.ar || playerStore.playMusic?.song?.artists || []) as Artist[]
);

// 播放控制相关
const play = computed(() => playerStore.isPlay);
const { pendingPlayback, pendingLabel, playControlLabel, playMusicEvent } = usePlaybackControl();
const playIcon = computed(() =>
  pendingPlayback.value ? 'ri-close-line' : play.value ? 'ri-pause-fill' : 'ri-play-fill'
);

// 播放设置弹窗
const showPlayerSettings = ref(false);

// 定时器相关
const sleepTimerRefresh = ref(0);
let sleepTimerInterval: ReturnType<typeof setInterval> | null = null;

const hasSleepTimerActive = computed(() => playerStore.hasSleepTimerActive);

const sleepTimerDisplayText = computed(() => {
  void sleepTimerRefresh.value; // 触发响应式更新

  const timer = playerStore.sleepTimer;
  if (timer.type === 'time' && timer.endTime) {
    const remaining = Math.max(0, timer.endTime - Date.now());
    const totalSeconds = Math.floor(remaining / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }
  if (timer.type === 'songs' && timer.remainingSongs) {
    return `${timer.remainingSongs}首`;
  }
  if (timer.type === 'end') {
    return '列表结束';
  }
  return '';
});

// 启动/停止定时器刷新
watch(
  [hasSleepTimerActive, () => playerStore.sleepTimer.type],
  ([active]) => {
    if (active && playerStore.sleepTimer.type === 'time') {
      if (!sleepTimerInterval) {
        sleepTimerInterval = setInterval(() => {
          sleepTimerRefresh.value = Date.now();
        }, 1000);
      }
    } else {
      if (sleepTimerInterval) {
        clearInterval(sleepTimerInterval);
        sleepTimerInterval = null;
      }
    }
  },
  { immediate: true }
);

// 播放模式
const { playMode, playModeIcon, playModeText, togglePlayMode: togglePlayModeBase } = usePlayMode();
// 打开播放列表
const showPlaylist = () => {
  playerStore.setPlayListDrawerVisible(true);
};

// 喜欢歌曲
const isFavorite = computed(() => {
  const id = Number(playMusic.value?.id);
  return Number.isFinite(id) && playerStore.favoriteList.includes(id);
});

const toggleFavorite = (event: Event) => {
  const id = Number(playMusic.value?.id);
  if (!Number.isFinite(id)) return;
  const nextFavorite = !isFavorite.value;
  if (isFavorite.value) {
    playerStore.removeFromFavorite(id);
  } else {
    playerStore.addToFavorite(id);
  }
  playFavoriteFeedback(event.currentTarget, nextFavorite);
};

// 歌词全屏控制
const showFullLyrics = ref(false);

const lyricsScrollerRef = ref<HTMLElement | null>(null);
// Keep the compact player's first layout independent of song length. A manual
// scroll gets the full list, including every offscreen line, before touchmove.
const compactExpanded = ref(false);
const previewCenter = ref(nowIndex.value);
const compactLines = computed(() => {
  const lines = lrcArray.value;
  const windowed = isAndroidApp && !compactExpanded.value && lines.length > 50;
  const center = windowed ? Math.min(lines.length - 1, Math.max(0, previewCenter.value)) : 0;
  const start = windowed ? Math.max(0, center - 12) : 0;
  const end = windowed ? Math.min(lines.length, center + 13) : lines.length;
  return lines.slice(start, end).map((line, i) => ({ line, idx: start + i }));
});
function expandLyrics() {
  if (isAndroidApp && !isLandscape.value && !showFullLyrics.value && lrcArray.value.length > 50)
    compactExpanded.value = true;
}
watch(lrcArray, () => {
  compactExpanded.value = false;
  previewCenter.value = nowIndex.value;
});
watch(nowIndex, (index) => {
  if (isAndroidApp && Math.abs(index - previewCenter.value) > 6) previewCenter.value = index;
});
watch(compactLines, (next, prev) => {
  if (
    !isAndroidApp ||
    !isVisible.value ||
    isLandscape.value ||
    showFullLyrics.value ||
    next[0]?.idx === prev[0]?.idx
  )
    return;
  const host = lyricsScrollerRef.value;
  if (!host) return;
  const anchor = host.querySelector<HTMLElement>('.now-text');
  const previousTop = anchor?.offsetTop;
  const scrollTop = host.scrollTop;
  nextTick(() => {
    if (host !== lyricsScrollerRef.value || !isVisible.value) return;
    if (
      !anchor?.isConnected ||
      previousTop === undefined ||
      (motionReduced() && !compactExpanded.value)
    ) {
      followCurrent(true);
      return;
    }
    const shift = anchor.offsetTop - previousTop;
    if (!shift) return;
    host.scrollTop = scrollTop + shift;
    if (scrollMotion?.host === host) scrollMotion.position = host.scrollTop;
  });
});
const isTouchScrolling = ref(false);
const touchStartY = ref(0);
let touchMoved = false;
let scrollFrame = 0;
let scrollMotion: {
  host: HTMLElement;
  target: number;
  position: number;
  velocity: number;
  last: number;
} | null = null;
const motionReduced = () => document.documentElement.hasAttribute('data-reduce-motion');
const stopLyricScroll = () => {
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
  scrollMotion = null;
};
let lyricFrame = 0;

const autoScrollTimer = ref<number | null>(null);

// 横屏检测相关
const { width, height } = useWindowSize();
const isLandscape = computed(() => width.value > height.value);
const landscapeLyricsRef = ref<HTMLElement | null>(null);

const showFullLyricScreen = () => {
  showFullLyrics.value = true;
};
const closeFullLyrics = () => {
  showFullLyrics.value = false;
};
watch([showFullLyrics, isLandscape], ([pure, landscape], _, cleanup) => {
  if (!pure || landscape) return;
  const entry = registerOverlay(closeFullLyrics, () =>
    document.querySelector('#mobile-drawer-target .fullscreen-lyrics')
  );
  cleanup(entry.remove);
});

// Keep the same heading visible as the artwork gives way to the lyrics.
let headingTransition: Animation | undefined;
watch(showFullLyrics, async (pure) => {
  const heading = (full: boolean) =>
    document.querySelector<HTMLElement>(
      full
        ? '#mobile-drawer-target .fullscreen-header .song-title'
        : '#mobile-drawer-target .ios-layout-container .song-title'
    );
  const from = heading(!pure)?.getBoundingClientRect();
  headingTransition?.cancel();
  if (!from?.width || motionReduced() || !isVisible.value) return;
  await nextTick();
  const title = heading(pure);
  if (!title || pure !== showFullLyrics.value) return;
  const to = title.getBoundingClientRect();
  if (!to.height) return;
  headingTransition = title.animate?.(
    [
      {
        translate: '0 ' + (from.top + from.height / 2 - to.top - to.height / 2) + 'px',
        scale: String(Math.min(1.6, from.height / to.height))
      },
      { translate: '0 0', scale: '1' }
    ],
    { duration: pure ? 390 : 320, easing: pure ? motion.expand : motion.close }
  );
});
const supportAutoScroll = computed(() => {
  return lrcArray.value.length > 0 && lrcArray.value[0].startTime !== -1;
});

// 滚动到当前歌词，添加错误处理和日志
const scrollToCurrentLyric = (immediate = false, customScrollerRef?: HTMLElement | null) => {
  try {
    const scrollerRef = customScrollerRef || lyricsScrollerRef.value;
    if (!scrollerRef) {
      console.log('歌词容器引用不存在');
      return;
    }

    if (!supportAutoScroll.value) {
      console.log('歌词不支持自动滚动');
      return;
    }

    // 如果用户正在手动滚动，不打断他们的操作
    if (isTouchScrolling.value && !immediate) {
      return;
    }

    const prefix = customScrollerRef ? 'landscape-' : '';
    const activeEl = scrollerRef.querySelector(`[id="${prefix}lyric-line-${nowIndex.value}"]`);
    if (!activeEl) {
      console.log(`找不到当前歌词元素: ${prefix}lyric-line-${nowIndex.value}`);
      return;
    }

    // Keep enough leading/trailing room to center even the first/last lyric.
    const inset = `${scrollerRef.clientHeight / 2}px`;
    if (scrollerRef.style.paddingBlock !== inset) scrollerRef.style.paddingBlock = inset;
    const containerRect = scrollerRef.getBoundingClientRect();
    const lineRect = activeEl.getBoundingClientRect();

    // 优化滚动位置计算，确保当前歌词在视图中央
    const scrollTop =
      scrollerRef.scrollTop +
      (lineRect.top - containerRect.top) -
      containerRect.height / 2 +
      lineRect.height / 2;

    const target = Math.max(
      0,
      Math.min(scrollTop, scrollerRef.scrollHeight - scrollerRef.clientHeight)
    );
    if (immediate || motionReduced()) {
      stopLyricScroll();
      scrollerRef.scrollTo({ top: target, behavior: 'instant' });
      return;
    }
    if (scrollMotion?.host === scrollerRef) {
      // A quick next lyric changes the destination, preserving the moving spring.
      scrollMotion.target = target;
      return;
    }
    stopLyricScroll();
    scrollMotion = {
      host: scrollerRef,
      target,
      position: scrollerRef.scrollTop,
      velocity: 0,
      last: performance.now()
    };
    const follow = (stamp: number) => {
      const motion = scrollMotion;
      if (!motion || !motion.host.isConnected) {
        stopLyricScroll();
        return;
      }
      const dt = (stamp - motion.last) / 1000;
      motion.last = stamp;
      const state = stepLyricSpring(motion.position, motion.velocity, motion.target, dt);
      motion.position = state.position;
      motion.velocity = state.velocity;
      motion.host.scrollTop = motionReduced() ? motion.target : motion.position;
      if (
        !motionReduced() &&
        (Math.abs(motion.target - motion.position) > 0.3 || Math.abs(motion.velocity) > 1)
      ) {
        scrollFrame = requestAnimationFrame(follow);
      } else {
        motion.host.scrollTop = motion.target;
        stopLyricScroll();
      }
    };
    scrollFrame = requestAnimationFrame(follow);
  } catch (err) {
    console.error('滚动歌词出错:', err);
  }
};

// The audio clock selects the line. Interaction only suspends following it.
const followCurrent = (immediate = false) => {
  if (isVisible.value)
    scrollToCurrentLyric(immediate, isLandscape.value ? landscapeLyricsRef.value : undefined);
};
watch(
  nowIndex,
  () => {
    wordPaint = undefined;
    followCurrent();
    if (isAndroidApp) paintLyrics();
  },
  { flush: 'post' }
);
let touching = false;
function releaseLyrics() {
  if (autoScrollTimer.value !== null) clearTimeout(autoScrollTimer.value);
  autoScrollTimer.value = null;
  touching = false;
  touchMoved = false;
  isTouchScrolling.value = false;
}
const handleScroll = () => {
  if (touching || !isTouchScrolling.value) return;
  if (autoScrollTimer.value !== null) clearTimeout(autoScrollTimer.value);
  autoScrollTimer.value = window.setTimeout(() => {
    releaseLyrics();
    followCurrent();
  }, 3000);
};
const handleTouchStart = (event: TouchEvent) => {
  stopLyricScroll();
  expandLyrics();
  releaseLyrics();
  touching = true;
  isTouchScrolling.value = true;
  touchStartY.value = event.touches[0].clientY;
};
const handleTouchMove = (event: TouchEvent) => {
  if (Math.abs(event.touches[0].clientY - touchStartY.value) > 8) touchMoved = true;
};
const handleTouchEnd = () => {
  touching = false;
  handleScroll();
};

// 封面样式循环切换
let coverFeedback: Animation | undefined;
const cycleCoverStyle = (event: Event) => {
  const styles = ['record', 'square', 'full'];
  const currentIdx = styles.indexOf(config.value.mobileCoverStyle);
  const nextIdx = (currentIdx + 1) % styles.length;
  config.value.mobileCoverStyle = styles[nextIdx] as 'record' | 'square' | 'full';

  coverFeedback?.cancel();
  if (motionReduced()) return;
  const container = event.currentTarget as HTMLElement;
  coverFeedback = container.animate?.(
    [
      { scale: '.94', opacity: 0.78 },
      { scale: '1', opacity: 1 }
    ],
    { duration: 380, easing: motion.settle }
  );
};

const {
  duration: scrubDuration,
  displayTime: progressDisplayTime,
  percentage: scrubPercentage,
  valueText: scrubValueText,
  isDragging: isProgressDragging,
  pointerDown: handleProgressPointerDown,
  pointerMove: handleProgressPointerMove,
  pointerUp: handleProgressPointerUp,
  pointerCancel: handleProgressPointerCancel,
  keyDown: handleProgressKeyDown,
  cancel: cancelProgressDrag
} = usePlaybackScrub();

// The progress rail takes over from manual lyric browsing. Clear inertial
// scrolling and the delayed return, while keeping the actual audio position.
watch(
  isProgressDragging,
  (dragging) => {
    if (!isAndroidApp || !dragging) return;
    releaseLyrics();
    followCurrent(true);
  },
  { flush: 'post' }
);

// Preview only. The live lyric index stays tied to the audio clock until release.
const scrubLine = computed(() => {
  if (
    !isAndroidApp ||
    !isProgressDragging.value ||
    config.value.hideLyrics ||
    !supportAutoScroll.value
  )
    return '';
  const time = progressDisplayTime.value;
  const i = getLrcIndex(time);
  if (!(lrcTimeArray.value[i] <= time + correctionTime.value)) return '';
  return lrcArray.value[i]?.text || '';
});

// 背景相关（由 composable 管理）
const { isDark, applyBackground } = useLyricBackground({
  writeBgColor: () => playerStore.playMusic.backgroundColor || undefined
});
const config = ref<LyricConfig>({ ...DEFAULT_LYRIC_CONFIG });

// 监听设置页等外部来源的配置变更，保持移动端播放页与设置页状态同步（#758）
const handleLyricConfigChange = () => {
  config.value = readLyricConfig();
};

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  background: {
    type: String,
    default: ''
  }
});

const themeMusic = {
  light: 'linear-gradient(to bottom, #ffffff, #f5f5f5)',
  dark: 'linear-gradient(to bottom, #1a1a1a, #000000)'
};

const emit = defineEmits(['update:modelValue']);

const isVisible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
});

// Only the controls time out. Media position, lyrics and vinyl always read the audio clock.
const quietLandscape = ref(false);
let idleHandle: number | undefined;
let wakeOnly = false;
function wakeLandscape(event?: Event) {
  if (!isAndroidApp) return;
  if (event?.type === 'pointerdown') wakeOnly = quietLandscape.value;
  if (event?.type === 'pointercancel') wakeOnly = false;
  else if (event?.type === 'keydown') wakeOnly = false;
  clearTimeout(idleHandle);
  quietLandscape.value = false;
  if (
    !isLandscape.value ||
    !isVisible.value ||
    !play.value ||
    showPlayerSettings.value ||
    pendingPlayback.value ||
    playerStore.playListDrawerVisible ||
    isProgressDragging.value ||
    !supportAutoScroll.value ||
    event?.type === 'pointerdown'
  )
    return;
  idleHandle = window.setTimeout(() => {
    if (!document.querySelector('.landscape-layout :focus-visible') && !touching)
      quietLandscape.value = true;
  }, 3000);
}
function guardWakeTap(e: MouseEvent) {
  if (wakeOnly && e.detail && (e.target as Element).closest('.landscape-lyrics-scroller'))
    e.stopPropagation();
  wakeOnly = false;
}
watch(
  [
    isLandscape,
    isVisible,
    play,
    showPlayerSettings,
    pendingPlayback,
    isProgressDragging,
    supportAutoScroll,
    () => playerStore.playListDrawerVisible
  ],
  () => wakeLandscape(),
  { immediate: true }
);
onBeforeUnmount(() => clearTimeout(idleHandle));

const artworkSampleUrl = computed(() => getImgUrl(playMusic.value.picUrl, '100y100'));
const particles = ref<InstanceType<typeof LyricParticles>>();
const atmosphereLight = ref<HTMLCanvasElement | null>(null);
const coverPalette = ref<Awaited<ReturnType<typeof getArtworkAtmosphereColors>>>(null);
watch(
  artworkSampleUrl,
  (url, _, onCleanup) => {
    if (!isAndroidApp) return;
    coverPalette.value = null;
    if (!url) return;
    // The mini player already loads this thumbnail. Sample it during idle time
    // instead of decoding and reading pixels on the first expand gesture.
    let cancelled = false;
    const sample = () => {
      void getArtworkAtmosphereColors(url).then((palette) => {
        if (!cancelled) coverPalette.value = palette;
      });
    };
    const idle =
      !isVisible.value && window.requestIdleCallback
        ? window.requestIdleCallback(sample, { timeout: 450 })
        : undefined;
    if (idle === undefined) sample();
    onCleanup(() => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
    });
  },
  { immediate: true }
);
const artworkAtmosphere = computed(() => {
  const palette = coverPalette.value;
  const fallback = playMusic.value.primaryColor || '#55585e';
  const base = palette?.base || fallback;
  const light = config.value.theme === 'light';
  const ground = light ? '#fafafa' : '#111116';
  return {
    base: tinycolor.mix(base, ground, light ? 80 : 66).toRgbString(),
    upper: tinycolor.mix(palette?.upper || base, ground, light ? 53 : 30).toRgbString(),
    lower: tinycolor.mix(palette?.lower || base, ground, light ? 58 : 38).toRgbString()
  };
});
// Prepaint the two farthest-corner ellipses once per palette. A small fixed
// texture avoids a pair of screen-sized gradient shaders on the first tap.
watch(
  [atmosphereLight, artworkAtmosphere],
  ([field, palette]) => {
    // Use a CPU backing store for this tiny, infrequently updated bitmap.
    const ctx = field?.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!field || !ctx) return;
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, field.width, field.height);
    function glow(x: number, y: number, stop: number, color: string) {
      if (!ctx) return;
      ctx.save();
      ctx.globalAlpha = 0.62;
      ctx.scale(ctx.canvas.width, ctx.canvas.height);
      ctx.translate(x, y);
      ctx.scale(Math.SQRT2 * Math.max(x, 1 - x), Math.SQRT2 * Math.max(y, 1 - y));
      const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, stop);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, tinycolor(color).setAlpha(0).toRgbString());
      ctx.fillStyle = gradient;
      ctx.fillRect(-stop, -stop, 2 * stop, 2 * stop);
      ctx.restore();
    }
    glow(0.76, 0.75, 0.54, palette.lower);
    glow(0.26, 0.33, 0.52, palette.upper);
  },
  { flush: 'post' }
);
const targetBackground = computed(() => {
  if (isAndroidApp) return artworkAtmosphere.value.base;
  if (config.value.theme !== 'default') {
    return themeMusic[config.value.theme] || props.background;
  }
  return props.background || playerStore.playMusic.backgroundColor || '#19191c';
});

// Quantize the audio clock to 2 Hz so Vue does not patch a full-screen blurred
// layer for every media timeupdate. The visual phase still pauses/seeks with audio.
const atmosphereAudioPhase = computed(() => Math.floor(nowTime.value * 2) / 2);
const coverUrl = computed(() =>
  getImgUrl(
    playMusic.value.picUrl,
    isLandscape.value
      ? '500y500'
      : config.value.mobileCoverStyle === 'full'
        ? '1024y1024'
        : '640y640'
  )
);
const previewUrl = computed(() => getImgUrl(playMusic.value.picUrl, '100y100'));
const displayedUrl = ref('');
// While parked, keep the current layout ready without rendering every
// progress tick or fetching high-resolution covers for the whole queue.
const expanded = ref(false);
const deckTrack = ref<string>();
// Start with the already decoded mini art. A superseded request may finish
// after a song/style change but must never replace the current artwork.
watch(
  [coverUrl, isVisible, expanded],
  ([url, visible, settled], _, cleanup) => {
    if (!isAndroidApp) return;
    // Keep only the decoded thumbnail on the first flight. Delay full resolution
    // and adjacent covers until the actual animation finishes, even on reversal.
    if (!visible || !settled) {
      if (displayedUrl.value !== url) displayedUrl.value = previewUrl.value;
      return;
    }
    const changed = deckTrack.value !== playMusic.value.picUrl;
    deckTrack.value = playMusic.value.picUrl;
    if (!url || url === previewUrl.value || displayedUrl.value === url) {
      displayedUrl.value = url;
      return;
    }
    if (changed || !displayedUrl.value) displayedUrl.value = previewUrl.value;
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    void image.decode().then(
      () => {
        if (!stale && url === coverUrl.value) displayedUrl.value = url;
      },
      () => {
        /* Keep the mini artwork if the larger variant fails. */
      }
    );
  },
  { immediate: true }
);
const mobileAtmosphereStyle = computed(() => {
  if (isAndroidApp) {
    return { '--art-base': artworkAtmosphere.value.base };
  }
  const audioPhase = atmosphereAudioPhase.value;
  return {
    '--art-tone': playerStore.playMusic.primaryColor || '#71695a',
    '--art-cover': playMusic.value.picUrl
      ? `url(${JSON.stringify(isAndroidApp ? displayedUrl.value : getImgUrl(playMusic.value.picUrl, '600y600'))})`
      : 'none',
    '--ambient-x': `${Math.sin(audioPhase / 9) * 3}%`,
    '--ambient-scale': String(1.08 + Math.sin(audioPhase / 13) * 0.02)
  };
});

// 监听目标背景变化并更新文字颜色
watch(
  targetBackground,
  (newBg) => {
    if (newBg) {
      applyBackground(newBg);
    }
  },
  { immediate: true }
);

// 组件卸载清理
onBeforeUnmount(() => {
  vinyl = null;
  stopLyricScroll();
  cancelAnimationFrame(lyricFrame);
  headingTransition?.cancel();
  coverFeedback?.cancel();
  window.removeEventListener(LYRIC_CONFIG_CHANGE_EVENT, handleLyricConfigChange);

  if (autoScrollTimer.value) {
    clearTimeout(autoScrollTimer.value);
  }

  // 清理睡眠定时器倒计时刷新 interval，避免组件卸载后残留、闭包持有 store 无法回收
  if (sleepTimerInterval) {
    clearInterval(sleepTimerInterval);
    sleepTimerInterval = null;
  }

  cancelProgressDrag();
});

const { navigateToArtist } = useArtist();

const handleArtistClick = (id: number) => {
  isVisible.value = false;
  navigateToArtist(id);
};

// 播放控制功能
const nextSong = () => {
  playerStore.nextPlay();
};

const prevSong = () => {
  playerStore.prevPlay();
};

const togglePlayMode = () => {
  togglePlayModeBase();
  showBottomToast(playModeText.value);
};

const closeMusicFull = () => {
  isVisible.value = false;
  playerStore.setMusicFull(false);
};

const coverGesture = isAndroidApp ? useAndroidCoverGesture(closeMusicFull, cycleCoverStyle) : null;
const coverEvents = coverGesture?.events ?? { click: cycleCoverStyle };
const swipeCue = coverGesture?.cue;
const swipeArmed = coverGesture?.armed;
const swipeStep = coverGesture?.direction;
const cueLeft = coverGesture?.cueLeft ?? 0;
const cueTop = coverGesture?.cueTop ?? 0;

onMounted(() => {
  config.value = readLyricConfig();
  window.addEventListener(LYRIC_CONFIG_CHANGE_EVENT, handleLyricConfigChange);
});

// 当显示状态变化时，更新封面与背景融合效果
watch(isVisible, (newVal) => {
  if (!newVal) {
    expanded.value = false;
    vinyl = null;
    stopLyricScroll();
    showPlayerSettings.value = false;
    cancelProgressDrag();
    showFullLyrics.value = false;
  }
});

// Only active lyric paint is sampled each frame; no list-wide reactive clock.
const lyricFill = (index: number, unit: 'word' | 'line') => {
  if (index !== nowIndex.value) return {};
  const progress = `var(--${unit}-progress, 0%)`;
  const { active, primary: dim } = textColors.value || getTextColors();
  const primary =
    showFullLyrics.value || isLandscape.value
      ? tinycolor(active).setAlpha(0.78).toRgbString()
      : dim;
  // A solid highlight with a changing width avoids rasterizing a new
  // hard-stop gradient for every word while the drawer is being composited.
  return {
    ...(isAndroidApp
      ? {
          backgroundColor: primary,
          backgroundImage: `linear-gradient(${active}, ${active})`,
          backgroundSize: `${progress} 100%`,
          backgroundRepeat: 'no-repeat'
        }
      : {
          backgroundImage: `linear-gradient(to right, ${active} ${progress}, ${primary} ${progress})`
        }),
    backgroundClip: 'text',
    WebkitBackgroundClip: 'text',
    ...(unit === 'word' ? { WebkitTextFillColor: 'transparent' } : { color: 'transparent' })
  };
};
const getLrcStyle = (index: number) => lyricFill(index, 'line');
const getWordStyle = (index: number) => lyricFill(index, 'word');
// Snapshot the active line once. Only spans whose fill actually changes
// incur a style write. Independent bounds also handle overlap and seeking back.
let wordPaint:
  | {
      line: HTMLElement;
      words: (typeof lrcArray.value)[number]['words'];
      runs: { element: HTMLElement; start: number; duration: number; fill: number }[];
    }
  | undefined;
let vinyl: HTMLElement | null = null;
let lastLightTime = -Infinity;
const paintLyrics = () => {
  if (!isVisible.value || document.hidden) return;
  const audio = audioService.getCurrentSound();
  if (!audio || !Number.isFinite(audio.currentTime)) return;
  const time = audio.currentTime;
  const light = atmosphereLight.value;
  const reduced = motionReduced();
  if (light && !reduced && time !== lastLightTime) {
    lastLightTime = time;
    const x = Math.sin(time * 0.46) * 13;
    const y = Math.sin(time * 0.32 + 1) * 10;
    light.style.transform = `translate3d(${x}%, ${y}%, 0)`;
  }
  if (isAndroidApp && config.value.mobileCoverStyle === 'record' && !reduced) {
    if (!vinyl?.isConnected)
      vinyl = document.querySelector('#mobile-drawer-target .record-style .cover-image');
    if (vinyl) vinyl.style.setProperty('--vinyl-angle', (time % 20) * 18 + 'deg');
  }
  const current = nowIndex.value;
  const synced = time + correctionTime.value;
  const index =
    synced >= lrcTimeArray.value[current] && synced < (lrcTimeArray.value[current + 1] ?? Infinity)
      ? current
      : getLrcIndex(time);
  particles.value?.draw(time);
  if (nowIndex.value !== index) {
    nowIndex.value = index;
    // The post-flush watcher paints the newly mounted word spans.
    return;
  }
  const scroller = isLandscape.value ? landscapeLyricsRef.value : lyricsScrollerRef.value;
  const prefix = isLandscape.value ? 'landscape-' : '';
  if (!scroller || index < 0 || !lrcArray.value[index]) return;
  const line = document.getElementById(prefix + 'lyric-line-' + index);
  const activeLine =
    line && scroller.contains(line) ? line : scroller.querySelector<HTMLElement>('.now-text');
  if (!activeLine || activeLine.id !== prefix + 'lyric-line-' + index) return;
  const start = lrcTimeArray.value[index];
  const end = lrcTimeArray.value[index + 1] ?? start + 1;
  const corrected = time + correctionTime.value;
  if (end > start) {
    const percent = Math.max(0, Math.min(100, ((corrected - start) / (end - start)) * 100));
    const words = lrcArray.value[index]?.words;
    if (!words?.length || !lrcArray.value[index].hasWordByWord) {
      activeLine.style.setProperty('--line-progress', `${percent}%`);
      return;
    }
    if (
      wordPaint?.line !== activeLine ||
      wordPaint.words !== words ||
      !wordPaint.runs[0]?.element.isConnected
    ) {
      const nodes = activeLine.querySelectorAll<HTMLElement>('.lyric-word');
      if (nodes.length !== words.length) return;
      wordPaint = {
        line: activeLine,
        words,
        runs: words.map((word, i) => ({
          element: nodes[i],
          start: word.startTime,
          duration: Math.max(1, word.duration),
          fill: -1
        }))
      };
    }
    const ms = corrected * 1000;
    for (const run of wordPaint.runs) {
      const fill = Math.max(0, Math.min(100, (100 * (ms - run.start)) / run.duration));
      if (fill === run.fill) continue;
      run.element.style.setProperty('--word-progress', fill + '%');
      run.fill = fill;
    }
  }
};
watch(
  nowTime,
  () => {
    if (isAndroidApp && !play.value && isVisible.value) paintLyrics();
  },
  { flush: 'post' }
);
watch(
  [isVisible, play, isLandscape],
  ([visible, playing]) => {
    cancelAnimationFrame(lyricFrame);
    if (!visible) return;
    let lastPaint = -Infinity;
    const tick = (stamp: number) => {
      if (!isVisible.value) return;
      // Sample at most once per 120 Hz interval. Direct seeks still paint immediately.
      if (stamp - lastPaint >= 1000 / 120 - 0.5) {
        lastPaint = stamp;
        paintLyrics();
      }
      if (play.value) lyricFrame = requestAnimationFrame(tick);
    };
    if (playing) lyricFrame = requestAnimationFrame(tick);
    else paintLyrics();
  },
  { immediate: true, flush: 'post' }
);
// A half-viewport inset left over from a taller window can keep the scroll
// container larger than its new grid row, overlapping the transport controls.
watch(
  [width, height],
  () => {
    if (!isAndroidApp || !isVisible.value) return;
    const host = isLandscape.value ? landscapeLyricsRef.value : lyricsScrollerRef.value;
    if (host) host.style.paddingBlock = '0px';
    followCurrent(true);
  },
  { flush: 'post' }
);
// Refs are ready after Vue mounts the drawer. No delayed scrolls can leak
// across a track switch, an interrupted mode change, or an orientation change.
watch(
  [
    lyricsScrollerRef,
    landscapeLyricsRef,
    isLandscape,
    lrcArray,
    showFullLyrics,
    isVisible,
    () => playMusic.value?.id,
    () => config.value.mobileCoverStyle
  ],
  () => {
    wordPaint = undefined;
    stopLyricScroll();
    releaseLyrics();
    followCurrent(true);
    paintLyrics();
  },
  { flush: 'post' }
);
</script>

<style scoped lang="scss">
#mobile-drawer-target {
  @apply top-0 left-0 absolute overflow-hidden flex flex-col w-full h-full;
  animation-duration: 300ms;

  // 通用控制按钮样式
  .main-button {
    color: var(--text-color-active);
    font-size: 30px;
  }

  // 通用进度条样式
  .apple-style-progress {
    @apply relative flex items-center cursor-pointer;
    min-height: 48px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;

    .progress-track {
      @apply relative w-full h-1 rounded-full;
      &::before,
      .progress-fill {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
        transform-origin: left center;
        scale: 1 var(--track-scale, 1);
        transition: scale 200ms var(--haru-settle, ease-out);
      }
      &::before {
        background: color-mix(in srgb, var(--text-color-active) 26%, transparent);
      }
      .progress-fill {
        background: var(--text-color-active);
      }
      .progress-cursor {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }
      .progress-thumb {
        @apply absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white;
        background: var(--text-color-active);
        box-shadow: 0 2px 8px #0002;
        z-index: 2;
        transition:
          transform 160ms ease-out,
          box-shadow 160ms ease-out;

        &.active {
          transform: translate(-50%, -50%) scale(1.3);
          box-shadow: 0 0 0 6px color-mix(in srgb, var(--text-color-active) 14%, transparent);
        }

        &:active {
          transform: translate(-50%, -50%) scale(1.3);
        }
      }
    }
  }

  // 通用唱片样式
  .record-style-common {
    @apply rounded-full relative;
    aspect-ratio: 1/1;

    // The grooves, soft reflections and spindle share one static texture.
    // Only the label rotates, in sync with the playback clock.
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      background: url('../../assets/vinyl.svg') center / contain no-repeat;
      pointer-events: none;
    }

    .img-wrapper {
      position: absolute;
      inset: 22%;
      overflow: hidden;
      border-radius: 50%;
      corner-shape: round;
    }
    .cover-image {
      @apply w-full h-full;
      animation: spin 20s linear infinite;
    }

    &.paused .cover-image {
      animation-play-state: paused;
    }
  }

  // 通用时间显示样式
  .time-info {
    @apply flex justify-between items-center;
    font-variant-numeric: tabular-nums;
    position: relative;

    .scrub-line {
      position: absolute;
      inset-inline: 58px;
      text-align: center;
      color: var(--text-color-active);
      font-size: 14px;
      font-weight: 600;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .current-time,
    .total-time {
      @apply text-sm;
      color: var(--text-color-active);
      opacity: 0.68;
    }
  }

  // 通用收藏按钮样式
  .favorite-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 22px;
    padding: 0;
    background: transparent;

    i {
      @apply text-xl;
      color: var(--text-color-primary);

      &.favorite {
        color: var(--accent, #fa2d48) !important;
      }
    }

    &.landscape {
      i {
        @apply text-3xl;
      }
    }
  }

  // 通用歌曲信息样式
  .song-info-common {
    @apply z-[9995];

    .song-title {
      @apply font-bold line-clamp-1;
      color: var(--text-color-active);
    }

    .song-artist {
      @apply font-medium line-clamp-1;
      color: var(--text-color-primary);
      opacity: 0.9;

      .artist-name {
        @apply cursor-pointer;

        &:hover {
          @apply underline;
        }
      }
    }
  }

  // 横屏模式布局
  &.is-landscape {
    .landscape-layout {
      @apply flex flex-row w-full h-full overflow-hidden px-8 gap-4;

      // 左侧区域
      .landscape-left-section {
        @apply h-full flex flex-col items-center justify-center pt-6 pb-6 px-3 relative;
        width: 35%;
        min-width: 320px;
        max-width: 480px;

        // 封面
        .landscape-cover-container {
          @apply flex-shrink-0 mx-auto mb-4 z-[9995];
          width: 85%;
          max-width: 260px;
          min-width: 180px;

          &.record-style {
            @extend .record-style-common;
          }
        }

        // 左侧进度条
        .landscape-progress-container {
          @apply mt-0 mb-2 px-2 w-full max-w-md;

          .apple-style-progress {
            height: 48px; // 增加高度使更容易点击

            .progress-thumb {
              @apply w-5 h-5;
            }
          }
        }
      }

      // 右侧区域
      .landscape-lyrics-section {
        @apply h-full flex-1 flex flex-col relative;

        // 歌曲信息
        .landscape-song-info {
          @apply flex justify-between items-center pt-5 z-[9995] px-4;
          @extend .song-info-common;

          .song-title {
            @apply text-2xl mb-1;
          }

          .song-artist {
            @apply text-base;
          }
        }

        // 歌词滚动区域
        .landscape-lyrics-scroller {
          @apply h-full w-full overflow-y-auto pt-24 pb-24;
          scroll-behavior: smooth;
          -webkit-overflow-scrolling: touch;
          mask-image: linear-gradient(
            to bottom,
            transparent 5%,
            black 15%,
            black 85%,
            transparent 95%
          );
          -webkit-mask-image: linear-gradient(
            to bottom,
            transparent 5%,
            black 15%,
            black 85%,
            transparent 95%
          );
        }

        // 控制按钮
        .landscape-main-controls {
          @apply fixed bottom-6 right-6 flex items-center z-[10000];

          .main-button {
            @apply mx-2;
            width: 54px;
            height: 54px;

            border-radius: 50%;

            &.play-pause {
              width: 70px;
              height: 70px;
              font-size: 36px;
            }
          }
        }
      }
    }
  }

  // 竖屏模式布局
  &:not(.is-landscape) {
    .ios-layout-container {
      @apply flex flex-col items-center justify-between w-full h-full pt-10;
      padding-bottom: 180px; // 为控制区域留出空间

      // 封面样式
      .cover-container {
        @apply relative mb-6 border-gray-900 z-[9995];

        &.record-style {
          @extend .record-style-common;
          width: var(--portrait-art-size);
          height: var(--portrait-art-size);
        }
      }

      // 歌曲信息
      .song-info {
        @apply flex flex-col items-center mb-5 w-full z-[9995];
        @extend .song-info-common;

        .song-title-container {
          @apply w-full text-center;

          .song-title {
            @apply text-2xl inline-block;
          }
        }

        .song-artist {
          @apply text-base mb-2;
        }

        .favorite-icon i {
          @apply text-2xl;
        }
      }
    }

    // 统一控制区域
    .unified-controls {
      @apply fixed bottom-0 left-0 right-0 px-6 pt-6 pb-6;
      background: transparent;
      height: 230px;
      pointer-events: auto;
      z-index: 10000 !important;

      .progress-container {
        @apply w-full mb-6;

        .apple-style-progress {
          height: 40px;

          .progress-thumb {
            @apply w-3 h-3;
          }
        }
      }

      .control-buttons {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        gap: 6px;
        .side-button {
          width: 44px;
          height: 44px;
          font-size: 24px;
          color: color-mix(in srgb, var(--text-color-active) 78%, transparent);
          .intelligence-active {
            color: var(--accent);
          }
        }
        .main-button {
          width: clamp(44px, 13vw, 56px);
          height: clamp(44px, 13vw, 56px);
        }
        .main-button.play-pause {
          width: clamp(56px, 16vw, 68px);
          height: clamp(56px, 16vw, 68px);
          font-size: 36px;
        }
      }
    }
  }
}

// 旋转动画
@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

// 根据封面样式调整容器布局
#mobile-drawer-target.cover-style-record {
  .ios-layout-container .cover-container {
    @apply mt-4;
  }
}

#mobile-drawer-target.cover-style-full {
  .ios-layout-container {
    @apply pt-0;
  }
}

// 过渡动画
.fade-enter-active,
.fade-leave-active {
  transition: opacity 180ms ease-out;
}
html:not([data-reduce-motion]) #mobile-drawer-target {
  .fade-leave-active :is(.song-title, .artist-name, .song-artist) {
    opacity: 0;
  }
  .fade-enter-active .lyrics-scroller {
    animation: lyrics-arrive 380ms var(--haru-settle, ease-out);
  }
  .fade-leave-active .lyrics-scroller {
    transition: translate 180ms var(--haru-close, ease-out);
  }
  .fade-leave-to .lyrics-scroller {
    translate: 0 10px;
  }
}
@keyframes lyrics-arrive {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@keyframes clickPulse {
  0% {
    opacity: 0.5;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.1);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes pulse {
  0% {
    opacity: 0.9;
  }
  50% {
    opacity: 1;
  }
  100% {
    opacity: 0.9;
  }
}

// 歌曲标题容器样式
.song-title-container {
  @apply w-full flex items-center justify-center relative;

  .song-title {
    @apply text-center text-2xl font-bold max-w-[80%] truncate;
    color: var(--text-color-active);
  }
}

// 通用歌词样式
.lyric-line {
  @apply cursor-pointer transition-all duration-300 font-medium;
  font-weight: 500;
  letter-spacing: var(--lyric-letter-spacing, 0);
  line-height: var(--lyric-line-height, 1.6);
  color: var(--text-color-primary);
  opacity: 0.8;

  &.no-scroll-tip {
    @apply text-base opacity-60 cursor-default py-2;
    color: var(--text-color-primary);
    font-weight: normal;

    span {
      padding-right: 0;
    }
  }

  span {
    background-clip: text !important;
    -webkit-background-clip: text !important;
  }

  &.now-text {
    @apply font-medium;
    color: var(--text-color-active);
    opacity: 1;
  }

  &.clicked {
    animation: clickPulse 0.3s ease-in-out;
  }

  .translation {
    @apply font-normal opacity-70 mt-1 text-base;
  }

  // 逐字歌词样式
  .word-by-word-lyric {
    @apply flex flex-wrap justify-center;

    .lyric-word {
      @apply inline-block;
      font-weight: inherit;
      font-size: inherit;
      letter-spacing: inherit;
      line-height: inherit;
      cursor: inherit;
      position: relative;
      padding-right: 0 !important;

      &:hover {
        background-color: rgba(255, 255, 255, 0.1);
      }
    }
  }
}

// 全屏歌词相关样式
.fullscreen-lyrics {
  @apply flex flex-col w-full h-full relative;

  &.light {
    background: linear-gradient(to bottom, #ffffff, #f5f5f5);
  }

  &.dark {
    background: linear-gradient(to bottom, #1a1a1a, #000000);
  }

  .fullscreen-header {
    @apply flex flex-col items-center shrink-0;
    padding: calc(var(--safe-area-inset-top, 0px) + 20px) 72px 12px;

    .song-title {
      @apply text-xl font-semibold text-center mb-1 max-w-full line-clamp-1;
      color: var(--text-color-active);
    }

    .artist-name {
      @apply text-sm text-opacity-80 text-center;
      color: var(--text-color-primary);
    }
  }

  .lyrics-scroller {
    @apply flex-1 overflow-y-auto px-4;
    scroll-behavior: smooth;
    -webkit-overflow-scrolling: touch;
    mask-image: linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%);
    -webkit-mask-image: linear-gradient(
      to bottom,
      transparent 0%,
      black 10%,
      black 90%,
      transparent 100%
    );
    padding-top: 100px;
    padding-bottom: 200px;
    margin-bottom: 180px;
    margin-top: 90px;

    .lyrics-padding-top {
      height: 70px;
      min-height: 70px;
    }

    .lyrics-padding-bottom {
      height: 150px;
      min-height: 150px;
    }

    .lyric-line {
      @apply px-6 py-4 text-center;
      font-size: var(--lyric-font-size, 22px);

      span {
        padding-right: 10px;
      }
    }

    .now-text {
      @apply text-2xl;
    }
  }
}

// Keep the moving cover out of the backdrop filter chain. The small glass
// buttons still sample the artwork directly.
html[data-android-app] .cover-top-edge {
  background: linear-gradient(color-mix(in srgb, var(--edge-tint) 62%, transparent), transparent);
  :deep(span) {
    display: none;
  }
}
.cover-top-edge {
  z-index: 2;
  height: calc(94px + var(--safe-area-inset-top, 0px));
  --edge-tint: color-mix(in srgb, var(--text-color-active) 3%, var(--art-tone, #18181c));
}
html[data-reduce-transparency] .cover-top-edge {
  display: none;
}
// 必要的控制按钮样式
.control-btn {
  position: absolute;
  z-index: 9999;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--text-color-active);
  &.timer-shortcut {
    right: calc(max(20px, var(--safe-area-inset-right, 0px)) + 54px);
    width: auto;
    padding: 0 14px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    border-radius: 999px;
  }
  background: rgba(142, 142, 142, 0.192);
  backdrop-filter: blur(12px);
  top: calc(var(--safe-area-inset-top, 0) + 20px);

  i {
    @apply text-xl;
    color: var(--text-color-active);
  }

  &.pure-mode {
    background: transparent;
    backdrop-filter: none;
  }
}

#mobile-drawer-target {
  // 横屏模式下的歌词样式
  &.is-landscape {
    .landscape-lyrics-section {
      .landscape-lyrics-scroller {
        .lyrics-padding-top {
          height: 30px;
          min-height: 30px;
        }

        .lyrics-padding-bottom {
          height: 100px;
          min-height: 100px;
        }

        .lyric-line {
          @apply px-4 py-3 text-left;
          font-size: 26px;
        }

        .now-text {
          @apply text-3xl;
        }
      }
    }

    .word-by-word-lyric {
      @apply justify-start;
    }
  }

  .unified-controls {
    &.fullscreen-mode {
      background: transparent;
    }
  }

  .ios-layout-container {
    .lyrics-container {
      @apply w-full flex-grow flex flex-col items-center justify-center mb-6 overflow-hidden cursor-pointer;

      .lyrics-wrapper {
        @apply w-full flex flex-col items-center justify-center;

        .lyric-line {
          @apply text-center py-1 transition-all duration-300 opacity-70;

          .translation {
            @apply text-sm opacity-60 mt-1;
          }
        }
      }

      .lyric-word {
        @apply px-[2px];
      }

      .no-lyrics {
        @apply text-center text-base opacity-60;
        color: var(--text-color-primary);
      }
    }
  }
}

.cover-container {
  // Keep the decoded image on its own layer while the exterior clip changes.
  // No persistent GPU allocation for the parked player or the record.
  &:not(.record-style) {
    corner-shape: var(--corner-surface);
    @supports (corner-shape: squircle) {
      &.haru-art-flight {
        isolation: isolate;
        will-change: transform;

        > .img-wrapper {
          transform: translateZ(0);
        }
      }
    }
  }
  // 方形封面样式
  &.square-style {
    @apply w-[85%] shadow-2xl shadow-black/50 rounded-xl overflow-hidden mt-8 aspect-square;

    .cover-image {
      @apply w-full h-full;
      transition: transform 0.3s ease-out;

      &:active {
        transform: scale(0.95);
      }
    }
  }

  // 全屏封面样式
  &.full-style {
    @apply w-full max-h-[50vh] relative overflow-hidden;

    &::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 40%;
      background: linear-gradient(
        transparent,
        var(--bg-color, rgba(25, 25, 25, 1)) 70%,
        var(--bg-color, rgba(25, 25, 25, 1))
      );
      z-index: 1;
      pointer-events: none;
    }

    .cover-image {
      @apply w-full h-auto shadow-lg;

      &.full-blend {
        mix-blend-mode: luminosity;
      }
    }
  }
}

.is-dark {
  .square-style {
    @apply shadow-2xl shadow-black/50;
  }
}
/* Keep the cover's character while giving the audio-clock lyrics most of the
   remaining viewport. Both lyric modes retain native touch scrolling. */
#mobile-drawer-target:not(.is-landscape) .ios-layout-container {
  padding-top: calc(var(--safe-area-inset-top, 0px) + 56px);
  padding-bottom: calc(var(--safe-area-inset-bottom, 0px) + 156px);
  gap: 12px;
  --portrait-art-size: min(68vw, 32svh, 320px);
}
#mobile-drawer-target:not(.is-landscape) .ios-layout-container .cover-container {
  width: var(--portrait-art-size);
  height: var(--portrait-art-size);
  flex-shrink: 0;
  margin: 0;
}
#mobile-drawer-target .ios-layout-container > .flex-1 {
  min-height: 0;
  justify-content: flex-start;
  gap: 8px;
}
#mobile-drawer-target .ios-layout-container .song-info {
  margin-bottom: 0;
}
.lyrics-expand {
  align-self: flex-end;
  color: var(--text-color-active);
  background: transparent;
  border: 0;
  min-height: 44px;
  padding: 8px 12px;
  font-size: 12px;
}
#mobile-drawer-target .ios-layout-container .lyrics-container {
  min-height: 100px;
  flex: 1;
  margin: 0;
}
#mobile-drawer-target .ios-layout-container .lyrics-container .lyrics-wrapper {
  height: 100%;
  overflow-y: auto;
  display: block;
  touch-action: pan-y;
  overscroll-behavior: contain;
  overflow-anchor: none;
  padding: 48px 8px;
  mask-image: linear-gradient(transparent, black 16%, black 84%, transparent);
}
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line {
  font-size: clamp(20px, 5.5vw, 28px);
  line-height: 1.5;
  padding: 12px 0;
  opacity: 0.45;
  color: var(--text-color-primary);
  transform: scale(0.96);
  transition:
    transform 380ms cubic-bezier(0.2, 1.3, 0.3, 1),
    opacity 240ms;
}
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line.now-text {
  opacity: 1;
  color: var(--text-color-active);
  transform: scale(1);
  font-weight: 600;
}
#mobile-drawer-target:not(.is-landscape) .unified-controls {
  bottom: calc(48px + var(--safe-area-inset-bottom, 0px));
  height: 140px;
  padding: 8px 24px 16px;
}
#mobile-drawer-target .unified-controls .progress-container {
  margin-bottom: 0;
}
#mobile-drawer-target .mobile-playback-pending {
  position: absolute;
  top: 0;
  left: 24px;
  right: 24px;
  transform: translateY(-100%);
  color: var(--text-color-active);
  pointer-events: none;
  text-align: center;
}
#mobile-drawer-target .fullscreen-lyrics {
  background: transparent;
}
#mobile-drawer-target .fullscreen-lyrics .lyrics-scroller {
  margin: 0;
  padding: 0 16px;
  margin-bottom: calc(184px + var(--safe-area-inset-bottom, 0px));
  mask-image: linear-gradient(transparent, black 18%, black 78%, transparent);
  min-height: 0;
  touch-action: pan-y;
  overscroll-behavior: contain;
}
#mobile-drawer-target .fullscreen-lyrics .lyrics-scroller .lyric-line {
  font-size: clamp(24px, 7vw, 36px);
  line-height: 1.5;
  text-align: left;
  padding: 16px;
}

#mobile-drawer-target .apple-style-progress:focus:not(:focus-visible) {
  outline: none;
}
.mobile-atmosphere {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
  /* Preblend the two opaque stops. Avoid a full-screen transparent
     colour-space conversion when the player is composited for the first time. */
  background-color: #18181c;
  background-image: radial-gradient(
    ellipse at 15% 55% in srgb,
    color-mix(in srgb, var(--art-tone) 36%, #18181c),
    #18181c 75%
  );
}
.mobile-atmosphere::before {
  content: '';
  position: absolute;
  /* The colour field needs no fine detail. Half the raster dimensions
     and compensate the blur radius/scale to retain the same soft edge. */
  inset: 37.5%;
  scale: 5;
  background-image: var(--art-cover);
  background-size: cover;
  background-position: center;
  filter: blur(13px) saturate(1.35) brightness(0.6);
  opacity: 0.5;
  transform: translateX(var(--ambient-x)) scale(var(--ambient-scale));
  transition: transform 1200ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}
.mobile-atmosphere.artwork-atmosphere {
  /* Keep the opaque ground independent from the cropped artwork and its
     blur passes while Android scales the drawer during predictive back. */
  transform: translateZ(0);
  background: var(--art-base);
}
.mobile-atmosphere.artwork-atmosphere::before {
  content: none;
}
.artwork-atmosphere-light {
  position: absolute;
  inset: -20%;
  width: 140%;
  height: 140%;
  pointer-events: none;
  transform: translate3d(0, 0, 0);
}
html[data-android-app] #mobile-drawer-target .fullscreen-lyrics {
  background: transparent;
}
@media (prefers-reduced-motion: reduce) {
  .artwork-atmosphere-light {
    transform: none !important;
  }
}
#mobile-drawer-target .ios-layout-container,
#mobile-drawer-target .fullscreen-lyrics {
  position: relative;
  z-index: 1;
}
#mobile-drawer-target.cover-style-full:not(.is-landscape) .ios-layout-container {
  padding-top: 0;
  gap: 0;
  padding-bottom: calc(180px + var(--safe-area-inset-bottom, 0px));
}
#mobile-drawer-target.cover-style-full:not(.is-landscape)
  .ios-layout-container
  .cover-container.full-style {
  width: 100%;
  height: clamp(240px, 43svh, 480px);
  max-height: none;
  border-radius: 0;
  overflow: hidden;
}
#mobile-drawer-target.cover-style-full .full-style::after {
  display: none;
}
#mobile-drawer-target.cover-style-full .full-style .img-wrapper,
#mobile-drawer-target.cover-style-full .full-style .cover-image {
  width: 100%;
  height: 100%;
}
#mobile-drawer-target.cover-style-full .full-style .cover-image.full-blend {
  mix-blend-mode: normal;
  box-shadow: none;
}
#mobile-drawer-target.cover-style-full .cover-container.full-style {
  box-shadow: none;
  mask-image: linear-gradient(
    black 50%,
    rgb(0 0 0 / 94%) 61%,
    rgb(0 0 0 / 54%) 78%,
    rgb(0 0 0 / 9%) 94%,
    transparent
  );
}
/* Pre-rasterized 1×256 alpha ramp for the five stops above. Using the same
   texture at all sizes avoids a cold gradient raster during the first flight. */
html[data-android-app]
  #mobile-drawer-target.cover-style-full:not(.is-landscape)
  .cover-container.full-style {
  mask-image: url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAEACAQAAADYN9QTAAAAMElEQVR42mNi+M/EwDCKBhT9J4UkUtk/Joa/YBLOQOPSWvwvKoMMLtna/8FCgDAJAHP0dAE56qi6AAAAAElFTkSuQmCC');
  mask-size: 100% 100%;
}
#mobile-drawer-target.cover-style-full .full-style :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 35%;
}
#mobile-drawer-target.cover-style-full .ios-layout-container > .flex-1 {
  width: calc(100% - 48px);
  margin-top: -8px;
}
#mobile-drawer-target.cover-style-full .ios-layout-container .song-info {
  position: relative;
  align-items: flex-start;
  padding-right: 56px;
}
#mobile-drawer-target.cover-style-full .song-info .song-title-container {
  text-align: left;
}
#mobile-drawer-target.cover-style-full .song-info .favorite-icon {
  position: absolute;
  right: 0;
  top: 8px;
}
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line {
  font-size: clamp(20px, var(--lyric-font-size, 5.5vw), 36px);
}
#mobile-drawer-target .fullscreen-lyrics .lyrics-scroller .lyric-line {
  font-size: clamp(24px, var(--lyric-font-size, 7vw), 48px);
}
html[data-android-app] #mobile-drawer-target .lyric-line .word-by-word-lyric {
  display: block;
  .lyric-word {
    display: inline;
    padding: 0;
  }
}
html[data-android-app] #mobile-drawer-target .lyric-line {
  contain: layout style;
}
/* Focus never changes line height, wrapping or padding. */
#mobile-drawer-target .lyric-line {
  overflow-wrap: anywhere;
  font-weight: 600;
  transform-origin: center;
  transition:
    transform 380ms var(--haru-settle, ease-out),
    opacity 240ms;
}
html[data-reduce-motion] #mobile-drawer-target .lyric-line {
  transform: none !important;
  transition: none !important;
}
#mobile-drawer-target .lyrics-scroller {
  scroll-behavior: auto;
}
#mobile-drawer-target .lyric-line:not(.now-text) {
  opacity: 0.56;
  transform: none;
}
#mobile-drawer-target .lyric-line.now-text {
  opacity: 1;
  filter: none;
  transform: scale(1.015);
  text-shadow: 0 0 16px color-mix(in srgb, var(--text-color-active) 24%, transparent);
}
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line,
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line.now-text {
  font-size: clamp(22px, var(--lyric-font-size, 5.5vw), 36px);
  padding: 16px 8px;
  font-weight: 600;
  line-height: 1.5;
}
#mobile-drawer-target .ios-layout-container .lyrics-wrapper .lyric-line.now-text {
  transform: scale(1.015);
}
#mobile-drawer-target .fullscreen-lyrics .lyrics-scroller .lyric-line,
#mobile-drawer-target .fullscreen-lyrics .lyrics-scroller .lyric-line.now-text {
  font-size: clamp(26px, var(--lyric-font-size, 7vw), 48px);
  padding: 16px;
  line-height: 1.5;
}
#mobile-drawer-target :is(.fullscreen-lyrics, .landscape-lyrics-scroller) .lyric-line {
  color: var(--text-color-active);
  transform-origin: left center;
  text-shadow: 0 1px 4px color-mix(in srgb, var(--lyric-shadow) 55%, transparent);
}
#mobile-drawer-target
  :is(.fullscreen-lyrics, .landscape-lyrics-scroller)
  .lyric-line:not(.now-text) {
  opacity: 0.5;
}
#mobile-drawer-target :is(.fullscreen-lyrics, .landscape-lyrics-scroller) .lyric-line.now-text {
  /* Text shadows over paint clipped to transparent glyphs obscure the fill.
     Apply the shadow to the finished active line instead. */
  text-shadow: none;
  filter: drop-shadow(0 1px 4px var(--lyric-shadow));
}
#mobile-drawer-target .lyric-line .translation {
  font-size: 0.6em;
  line-height: 1.45;
  margin-top: 5px;
  opacity: 0.85;
}
#mobile-drawer-target .lyric-line .lyric-word {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  #mobile-drawer-target .lyric-line {
    transition: none;
    transform: none;
  }
}
#mobile-drawer-target .control-btn,
#mobile-drawer-target .side-button {
  min-width: 44px;
  min-height: 44px;
}
#mobile-drawer-target button:focus-visible,
#mobile-drawer-target [role='button']:focus-visible,
#mobile-drawer-target [role='slider']:focus-visible {
  outline: 2px solid var(--text-color-active);
  outline-offset: 4px;
}
#mobile-drawer-target .apple-style-progress {
  min-height: 44px;
}
#mobile-drawer-target .lyrics-expand {
  position: absolute;
  left: 0;
  top: 0;
  width: 44px;
  padding: 0;
  font-size: 22px;
  opacity: 0.8;
}
/* Symmetric title gutters keep the heading centered independently of Like. */
#mobile-drawer-target:not(.is-landscape) .ios-layout-container .song-info {
  position: relative;
  align-items: center;
  padding-inline: 0;
  text-align: center;
  gap: 8px;
}
#mobile-drawer-target:not(.is-landscape) .ios-layout-container .song-title-container {
  width: 100%;
  padding-inline: 48px;
  box-sizing: border-box;
  justify-content: center;
  text-align: center;
}
#mobile-drawer-target:not(.is-landscape)
  .ios-layout-container
  .song-info
  .song-title-container
  .song-title {
  margin: 0;
  width: 100%;
  max-width: 100%;
  font-family:
    -apple-system, BlinkMacSystemFont, 'SF Pro Display', Roboto, 'Noto Sans CJK SC',
    'Microsoft YaHei', sans-serif;
  font-size: clamp(24px, 7vw, 32px);
  font-weight: 700;
  line-height: 1.18;
  letter-spacing: -0.035em;
  text-align: center;
  white-space: normal;
  text-overflow: clip;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  text-wrap: balance;
}
#mobile-drawer-target:not(.is-landscape) .ios-layout-container .song-artist {
  width: 100%;
  padding-inline: 48px;
  box-sizing: border-box;
  text-align: center;
  color: var(--text-color-active);
  font-size: 16px;
  font-weight: 500;
  line-height: 1.5;
  margin: 0;
}
#mobile-drawer-target:not(.is-landscape) .ios-layout-container .song-info .favorite-icon {
  position: absolute;
  right: 0;
  top: 0;
  min-width: 44px;
  min-height: 44px;
}
/* A fixed lyric viewport keeps the audio anchor stable when controls fade. */
#mobile-drawer-target.is-landscape .landscape-layout.split-player {
  --gutter: max(16px, var(--safe-area-inset-left, 0px), var(--safe-area-inset-right, 0px));
  --edge: max(12px, var(--safe-area-inset-top, 0px));
  --foot: max(12px, var(--safe-area-inset-bottom, 0px));
  --art-size: min(36vw, calc(50vw - 120px), calc(100svh - var(--edge) - var(--foot) - 80px));
  display: grid;
  position: relative;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1fr) 60px;
  gap: 12px 24px;
  padding: var(--edge) var(--gutter) var(--foot);
  box-sizing: border-box;
  .landscape-left-section,
  .landscape-lyrics-section {
    display: contents;
  }
  .landscape-left-section :deep(.artwork-deck) {
    grid-area: 1/1;
    place-self: center;
    width: var(--art-size);
    height: var(--art-size);
    z-index: 1;
  }
  .landscape-left-section .landscape-cover-container {
    grid-area: 1/1;
    place-self: center;
    width: var(--art-size);
    height: var(--art-size);
    min-width: 0;
    max-width: none;
    max-height: none;
    margin: 0;
    &:not(.record-style) {
      border-radius: var(--radius-cover);
      corner-shape: var(--corner-surface);
      box-shadow: 0 12px 24px #0003;
      overflow: hidden;
      .img-wrapper,
      .cover-image,
      :deep(img) {
        width: 100%;
        height: 100%;
        object-fit: cover;
        mask-image: none;
      }
    }
  }
  .landscape-lyrics-section .landscape-song-info {
    grid-area: 2/1;
    align-self: center;
    justify-self: center;
    width: min(100%, max(var(--art-size), 248px));
    padding: 0;
    gap: 12px;
    > div {
      min-width: 0;
    }
    .song-title {
      font-size: clamp(18px, 2.6vw, 26px);
      margin: 0;
      line-height: 1.3;
    }
    .song-artist {
      font-size: 15px;
    }
    .favorite-icon {
      position: static;
      display: grid;
      place-items: center;
      margin: 0;
      width: 44px;
      height: 44px;
      flex: none;
    }
  }
  .landscape-lyrics-section .landscape-lyrics-scroller {
    grid-area: 1/2/3/3;
    box-sizing: border-box;
    min-height: 0;
    touch-action: pan-y;
    overscroll-behavior: contain;
    scroll-behavior: auto;
    padding-inline: 8px 32px;
    transform: translateY(-50px);
    clip-path: inset(0 0 66px);
    mask-image: linear-gradient(
      transparent 14%,
      black 26%,
      black calc(100% - 126px),
      transparent calc(100% - 76px)
    );
    .lyric-line,
    .lyric-line.now-text {
      padding: 12px 8px;
      font-size: clamp(20px, 3vw, 36px);
      line-height: 1.36;
      font-weight: 650;
      transform-origin: left center;
    }
  }
  .landscape-left-section .landscape-progress-container,
  .landscape-lyrics-section .landscape-main-controls {
    grid-area: 2/2;
    position: relative;
    inset: auto;
    margin: 0;
    width: 100%;
    max-width: none;
    padding: 0 12px;
    align-self: center;
    z-index: 3;
  }
  .landscape-left-section .landscape-progress-container {
    translate: 0 -48px;
    .apple-style-progress {
      height: 44px;
      .progress-thumb {
        width: 14px;
        height: 14px;
      }
    }
    .time-info {
      font-size: 12px;
      .current-time,
      .total-time {
        font-size: 12px;
      }
    }
  }
  .landscape-lyrics-section .landscape-main-controls {
    display: flex;
    justify-content: space-between;
    button.main-button,
    button.side-button {
      display: grid;
      place-items: center;
      width: 44px;
      height: 48px;
      margin: 0;
      padding: 0;
      &.side-button {
        color: var(--text-color-active);
      }
      i {
        font-size: 26px;
      }
      &.side-button i {
        font-size: 20px;
      }
      &.play-pause {
        width: 50px;
        height: 50px;
        i {
          font-size: 30px;
        }
      }
    }
  }
  .playback-pending {
    grid-area: 1/2;
    align-self: end;
    margin: 0 0 64px;
    z-index: 4;
  }
  &.controls-hidden {
    .landscape-lyrics-section .landscape-main-controls,
    .landscape-left-section .landscape-progress-container {
      opacity: 0;
      transform: translateY(12px);
      pointer-events: none;
    }
    .landscape-lyrics-section .landscape-lyrics-scroller {
      clip-path: inset(0);
      transform: none;
      mask-image: linear-gradient(transparent, black 15%, black 85%, transparent);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .landscape-lyrics-scroller,
    .landscape-main-controls,
    .landscape-progress-container {
      transition:
        transform 420ms cubic-bezier(0.22, 0.8, 0.24, 1),
        opacity 240ms ease,
        clip-path 360ms ease;
    }
  }
}
#mobile-drawer-target.is-landscape:has(.split-player) > .control-btn {
  top: max(8px, var(--safe-area-inset-top, 0px));
  &.left-5 {
    left: max(8px, var(--safe-area-inset-left, 0px));
  }
  &.right-5 {
    right: max(8px, var(--safe-area-inset-right, 0px));
  }
}
.swipe-cue {
  position: absolute;
  z-index: 10001;
  translate: -50% -50%;
  display: flex;
  gap: 12px;
  align-items: center;
  max-width: min(72vw, 264px);
  padding: 8px 16px 8px 12px;
  border-radius: 999px;
  background: rgb(20 20 24 / 88%);
  color: white;
  pointer-events: none;
  box-shadow: 0 8px 24px #0003;
  img {
    width: 36px;
    height: 36px;
    border-radius: 12px;
    object-fit: cover;
  }
  i {
    font-size: 20px;
  }
  span {
    min-width: 0;
  }
  small,
  strong {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  small {
    font-size: 11px;
    opacity: 0.75;
  }
  strong {
    font-size: 15px;
  }
  &.armed {
    background: #fafafa;
    color: #161619;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .swipe-cue {
    transition:
      scale 280ms cubic-bezier(0.2, 1.38, 0.3, 1),
      opacity 140ms ease-out,
      background-color 140ms ease-out,
      color 140ms ease-out;
    &.armed {
      scale: 1.06;
    }
  }
  .swipe-cue.cover-cue-enter-from,
  .swipe-cue.cover-cue-leave-to {
    scale: 0.85;
    opacity: 0;
  }
}

#mobile-drawer-target .fullscreen-lyrics .fullscreen-header {
  padding-inline: 80px;
  .song-title {
    font-size: 18px;
    line-height: 24px;
    margin-bottom: 2px;
  }
  .artist-name {
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    line-height: 18px;
  }
}
#mobile-drawer-target .fullscreen-lyrics .fullscreen-header.with-timer {
  padding-inline: 72px 162px;
  align-items: flex-start;
}
#mobile-drawer-target .control-btn.pure-mode:not(.timer-shortcut) {
  background: color-mix(in srgb, var(--text-color-active) 8%, transparent);
  box-shadow: 0 3px 9px -3px #0002;
}
#mobile-drawer-target .main-button.play-pause {
  background: #fafafa;
  color: #19191d;
  border-radius: 50%;
  line-height: 1;
  box-shadow: 0 4px 16px #0002;
  i {
    color: inherit;
  }
  .ri-play-fill {
    translate: 2px 0;
  }
}
#mobile-drawer-target
  .apple-style-progress:is(:focus-visible, :active, .scrubbing)
  .progress-track {
  --track-scale: 2;
}
</style>
