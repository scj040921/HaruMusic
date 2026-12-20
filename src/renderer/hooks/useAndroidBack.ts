import { Capacitor, registerPlugin } from '@capacitor/core';
import { nextTick, onBeforeUnmount, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { topOverlay } from '@/services/overlayStack';
import { usePlayerStore } from '@/store/modules/player';

type BackEvent = Event & {
  phase: 'start' | 'progress' | 'cancel' | 'commit';
  edge?: number;
  progress?: number;
};

export function useAndroidBack() {
  const router = useRouter();
  const player = usePlayerStore();
  const { t } = useI18n();
  const native = registerPlugin<{ setEnabled(options: { enabled: boolean }): Promise<void> }>(
    'HaruBack'
  );
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const destination = () => {
    const route = router.currentRoute.value;
    return (
      topOverlay() ??
      (player.playListDrawerVisible
        ? 'queue'
        : player.musicFull
          ? 'player'
          : route.path !== '/'
            ? route.fullPath
            : null)
    );
  };
  const commit = () => {
    const overlay = topOverlay();
    if (overlay) overlay.close();
    else if (player.playListDrawerVisible) player.setPlayListDrawerVisible(false);
    else if (player.musicFull) player.setMusicFull(false);
    else if (router.currentRoute.value.path !== '/') {
      if (router.options.history.state.back) router.back();
      else void router.replace('/');
    }
  };
  // Freeze ownership at gesture start. A newly arrived dialog must never be
  // dismissed by the end of a gesture begun on another surface.
  let owner: ReturnType<typeof destination> | undefined;
  let preview: Animation | undefined;
  let hint: HTMLElement | undefined;
  let cancelled = false;
  let releaseRoute: (() => void) | undefined;
  function interrupt() {
    if (owner !== undefined) cancelled = true;
    clear();
  }
  function onVisibility() {
    if (document.hidden) interrupt();
  }
  function clear() {
    releaseRoute?.();
    releaseRoute = undefined;
    preview?.cancel();
    preview = undefined;
    hint?.remove();
    hint = undefined;
    owner = undefined;
  }
  function start(event: BackEvent) {
    clear();
    cancelled = false;
    owner = destination();
    if (!owner || motion.matches) return;
    const overlay = topOverlay();
    const layer = overlay
      ? overlay.panel?.()
      : document.querySelector<HTMLElement>(
          owner === 'player'
            ? '.mobile-now-playing-drawer'
            : owner === 'queue'
              ? '.playlist-panel'
              : '.mobile-content'
        );
    if (!layer?.animate) return;
    const sign = event.edge === 1 ? -1 : 1;
    const sheet = !!overlay || owner === 'queue';
    if (layer.classList.contains('mobile-content')) {
      const back = router.resolve(String(router.options.history.state.back || '/'));
      hint = document.createElement('span');
      hint.className = 'android-back-destination';
      hint.ariaHidden = 'true';
      hint.textContent = '‹  ' + (back.meta.title ? t(String(back.meta.title)) : 'HaruMusic');
      layer.before(hint);
    }
    preview = layer.animate(
      [
        {
          translate: '0 0',
          scale: '1',
          opacity: 1,
          ...(!sheet ? { clipPath: 'inset(0 round 0px)' } : {})
        },
        {
          translate: sheet ? '0 48px' : `${sign * 3}vw 24px`,
          scale: sheet ? '.94' : '.88',
          opacity: sheet ? 0.74 : 0.93,
          ...(!sheet ? { clipPath: 'inset(0 round 36px)' } : {})
        }
      ],
      { duration: 240, fill: 'both', easing: 'cubic-bezier(.2,.75,.3,1)' }
    );
    preview.pause();
    preview.currentTime = 0;
  }
  function handle(raw: Event) {
    const event = raw as BackEvent;
    if (event.phase === 'start') start(event);
    if (cancelled && event.phase !== 'start') {
      if (event.phase === 'commit' || event.phase === 'cancel') cancelled = false;
      return;
    }
    if (event.phase === 'progress' || event.phase === 'start') {
      if (owner !== undefined && owner !== destination()) return interrupt();
      if (preview && owner === destination()) {
        preview.currentTime = Math.min(1, Math.max(0, event.progress || 0)) * 240;
      }
    } else if (event.phase === 'cancel') {
      owner = undefined;
      const animation = preview;
      if (!animation || !animation.currentTime) return clear();
      animation.reverse();
      animation.finished.then(
        () => {
          if (preview === animation) clear();
        },
        () => {}
      );
    } else if (event.phase === 'commit') {
      if (owner === undefined || owner === destination()) {
        // history.back() completes asynchronously. Keep the preview in place
        // until the route watcher has sampled the actual outgoing rectangle.
        if (preview && typeof owner === 'string' && owner.startsWith('/')) {
          const ending = preview;
          const release = () => {
            if (preview === ending) clear();
          };
          const off = router.afterEach(() => void nextTick(release));
          const timeout = window.setTimeout(release, 800);
          releaseRoute = () => {
            clearTimeout(timeout);
            off();
          };
          owner = undefined;
          commit();
          return;
        }
        commit();
        // Let Vue measure the in-progress cover before removing the gesture transform.
        if (preview && owner === 'player') {
          const ending = preview;
          queueMicrotask(() => {
            if (ending === preview) clear();
          });
          return;
        }
      }
      clear();
    }
  }
  window.addEventListener('haru-back', handle);
  window.addEventListener('pagehide', interrupt);
  window.addEventListener('resize', interrupt);
  document.addEventListener('visibilitychange', onVisibility);
  motion.addEventListener('change', interrupt);
  const available = Capacitor.isPluginAvailable('HaruBack');
  watch(
    () => Boolean(destination()),
    (enabled) => {
      if (available) void native.setEnabled({ enabled }).catch(console.warn);
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    clear();
    window.removeEventListener('haru-back', handle);
    window.removeEventListener('pagehide', interrupt);
    window.removeEventListener('resize', interrupt);
    document.removeEventListener('visibilitychange', onVisibility);
    motion.removeEventListener('change', interrupt);
    if (available) void native.setEnabled({ enabled: false }).catch(console.warn);
  });
}
