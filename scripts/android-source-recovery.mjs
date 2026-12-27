import assert from 'node:assert/strict';
import { checkPlayerInterruptions } from './android-player-interruptions.mjs';
import { mkdirSync } from 'node:fs';
const apk = process.env.ANDROID_TEST_APK;
const base = apk ? 'https://localhost/' : process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5177/';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const page = await browser.newPage({
  viewport: { width: 394, height: 852 },
  isMobile: true,
  hasTouch: true
});
page.setDefaultTimeout(12000);
const dir = 'artifacts/android-motion/source-recovery' + (apk ? '/package' : '');
mkdirSync(dir, { recursive: true });
const shot = (name) =>
  page.screenshot({
    path: dir + '/' + name + '.png',
    style: '#__vue-devtools-container__{display:none!important}'
  });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const wav = Buffer.alloc(44 + 16000 * 30);
wav.write('RIFF');
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
let allow = false,
  official = 0,
  custom = 0;
try {
  await page.addInitScript(() => {
    window.CapacitorCustomPlatform = { name: 'android' };
    window.Capacitor = {
      nativeCallback: () => 'stub',
      nativePromise: async () => ({}),
      PluginHeaders: ['HaruBack', 'HaruMedia'].map((name) => ({
        name,
        methods: ['setEnabled', 'update', 'addListener', 'removeListener'].map((name) => ({
          name,
          rtype: 'promise'
        }))
      }))
    };
    sessionStorage.setItem('haru-intro-seen', '1');
    localStorage.setItem('disclaimer_agreed_timestamp', '1');
    if (!localStorage.getItem('appSettings'))
      localStorage.setItem(
        'appSettings',
        JSON.stringify({
          customApiPlugin: JSON.stringify({
            name: 'Test',
            apiUrl: 'https://example.org/stream',
            params: { id: '{songId}' },
            responseUrlPath: 'url'
          }),
          enabledMusicSources: ['netease', 'customApi'],
          musicSourceOrder: ['netease', 'customApi'],
          musicSourceUnifiedMigrated: true
        })
      );
    localStorage.setItem('song_source_34', '["netease"]');
    window.loadModule = (path) =>
      import(
        performance.getEntriesByType('resource').find((r) => new URL(r.name).pathname === path)
          ?.name || path
      );
  });
  const artist = { id: 16, name: '真栗', picUrl: base + 'icon.png' };
  const album = {
    id: 25,
    name: '王道赋',
    picUrl: base + 'icon.png',
    artist,
    artists: [artist],
    description: '《三国志：王道天下》主题曲',
    size: 2
  };
  const songs = ['王道赋（《三国志：王道天下》主题曲）', '王道赋（伴奏）'].map((name, i) => ({
    id: 34 + i,
    name,
    ar: [artist],
    al: album,
    dt: 30000,
    source: 'netease'
  }));
  await page.route('http://127.0.0.1:30488/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const send = (json) => route.fulfill({ json });
    if (path === '/__health') return send({ service: 'harumusic' });
    if (path === '/top/album') return send({ code: 200, albums: [album] });
    if (path === '/album') return send({ code: 200, album, songs });
    if (path === '/lyric/new') {
      const lyric = Array.from({ length: 180 }, (_, i) => {
        const stamp = (n) => String(n).padStart(2, '0');
        return `[${stamp(Math.floor(i / 20))}:${stamp((i % 20) * 3)}.00]第 ${i + 1} 行 · 歌词同步测试`;
      }).join('\n');
      return send({ code: 200, lrc: { lyric, version: 1 } });
    }
    if (path === '/song/url/v1') {
      official++;
      return send({ code: -460, data: [] });
    }
    if (path === '/__http') {
      const { options } = route.request().postDataJSON();
      if (options.responseType === 'media-probe')
        return send({ statusCode: 206, headers: { 'content-type': 'audio/wav' } });
      if (options.params.id === '34') custom++;
      return send({ statusCode: 200, body: allow ? { url: 'https://example.org/audio.wav' } : {} });
    }
    if (path === '/__media') return route.fulfill({ body: wav, contentType: 'audio/wav' });
    return send({ code: 200, data: [], artists: [], songs: [], result: { songs: [] } });
  });
  if (apk) {
    const { unzipSync } = await import('fflate');
    const { readFileSync } = await import('node:fs');
    const zip = unzipSync(readFileSync(apk), {
      filter: (e) => e.name.startsWith('assets/public/') && !e.name.includes('/nodejs/')
    });
    const mime = {
      js: 'text/javascript',
      css: 'text/css',
      html: 'text/html',
      png: 'image/png',
      svg: 'image/svg+xml',
      woff2: 'font/woff2',
      ttf: 'font/ttf',
      json: 'application/json'
    };
    await page.route('https://localhost/**', (route) => {
      const path = new URL(route.request().url()).pathname.slice(1) || 'index.html';
      const file = zip['assets/public/' + path];
      if (!file) return route.fulfill({ status: 404, body: 'unknown' });
      return route.fulfill({
        body: Buffer.from(file),
        contentType: mime[path.split('.').at(-1)] || 'application/octet-stream'
      });
    });
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        window.testAudio = { getCurrentSound: () => this };
        return play.call(this);
      };
    });
  }
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page
    .locator('.home-list-card img')
    .first()
    .evaluate((img) => img.decode());
  await page.locator('.home-list-card').first().click();
  await page.locator('img.haru-art-flight').waitFor();
  const shift = await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    const flight = document.querySelector('img.haru-art-flight');
    const cover = document.querySelector('.music-list-page .cover-container');
    const geometry = flight.getAnimations().find((a) => a.effect.getKeyframes()[0].transform);
    geometry.pause();
    geometry.currentTime = 200;
    cover.style.transform = 'translateY(32px)';
    document.dispatchEvent(new Event('scroll'));
    await frame();
    await frame();
    const target = geometry.effect.getKeyframes().at(-1).transform;
    const offset = new DOMMatrix(target).m42;
    cover.style.transform = 'translateY(150vh)';
    document.dispatchEvent(new Event('scroll'));
    await frame();
    await frame();
    cover.style.transform = '';
    return offset;
  });
  assert.ok(Math.abs(shift - 32) < 1, 'new landing point ' + shift);
  await page.locator('img.haru-art-flight').waitFor({ state: 'detached', timeout: 1000 });
  console.log('Updated target and missing-target fade passed');

  await page.locator('.play-all-btn').waitFor();
  await page.locator('.play-all-btn').click();
  const issue = page.locator('.playback-issue');
  await issue.waitFor();
  await page.waitForTimeout(450);
  await shot('album');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.waitForTimeout(200);
  await shot('narrow');
  assert.ok(
    await page.locator('.playback-issue').evaluate((el) => el.scrollWidth <= el.clientWidth)
  );
  await page.setViewportSize({ width: 394, height: 852 });
  assert.equal(await page.locator('.n-message--error').count(), 0);
  await issue.locator('.issue-copy').click();
  assert.match(await issue.innerText(), /-460/);
  assert.equal(official, 1);
  assert.equal(custom, 1);
  await issue.getByRole('button', { name: '音源', exact: true }).click();
  await page.locator('.music-free-plugin-catalog').waitFor();
  await page.waitForTimeout(400);
  await shot('sources');
  await page.evaluate(() => {
    for (const phase of ['start', 'progress'])
      window.dispatchEvent(
        Object.assign(new Event('haru-back'), { phase, progress: 0.61, edge: 1 })
      );
  });
  await page.waitForFunction(
    () => parseFloat(getComputedStyle(document.querySelector('.responsive-panel')).scale) < 1
  );
  await page.evaluate(() =>
    window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'cancel' }))
  );
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('.responsive-panel')).scale === 'none'
  );

  // An orientation change invalidates the original destination. A late commit must be harmless.
  await page.evaluate(() => {
    for (const phase of ['start', 'progress'])
      window.dispatchEvent(
        Object.assign(new Event('haru-back'), { phase, progress: 0.4, edge: 0 })
      );
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'commit' }));
  });
  await page.waitForTimeout(250);
  assert.ok(await page.locator('.responsive-panel').isVisible());
  assert.equal(
    await page.locator('.responsive-panel').evaluate((el) => getComputedStyle(el).scale),
    'none'
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    for (const phase of ['start', 'progress'])
      window.dispatchEvent(
        Object.assign(new Event('haru-back'), { phase, progress: 0.7, edge: 1 })
      );
  });
  assert.equal(
    await page.locator('.responsive-panel').evaluate((el) => getComputedStyle(el).scale),
    'none'
  );
  await page.evaluate(() =>
    window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'cancel' }))
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    for (const phase of ['start', 'commit'])
      window.dispatchEvent(Object.assign(new Event('haru-back'), { phase, progress: 1, edge: 0 }));
  });
  await page.locator('.music-free-plugin-catalog').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('.music-list-page').isVisible());
  allow = true;
  await issue.getByRole('button', { name: '重试' }).click();
  await issue.waitFor({ state: 'detached' });
  if (!apk)
    await page.evaluate(async () => {
      window.testAudio = (await window.loadModule('/services/audioService.ts')).audioService;
    });
  await page.waitForFunction(() => {
    const audio = window.testAudio?.getCurrentSound();
    return audio && audio.src.includes('/__media') && !audio.paused && audio.currentTime > 0.15;
  });
  const clock = await page.evaluate(() => window.testAudio.getCurrentSound().currentTime);
  await page.waitForFunction(
    (at) => window.testAudio.getCurrentSound().currentTime > at + 0.2,
    clock
  );

  assert.equal(custom, 2);
  await page.waitForTimeout(400);
  await shot('playing');
  console.log('Rejection, retry and advancing audio verified', official, custom);
  // Measure from the actual tap, including any work before the first animation frame.
  // Headless rAF samples are diagnostic only, not device frame-time thresholds.
  const gaps = await page.evaluate(async () => {
    const measure = async (open) => {
      const start = performance.now();
      let last = start,
        longest = 0;
      if (open) document.querySelector('.mini-song-info').click();
      else window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'commit' }));
      do {
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
      } while (last - start < 500);
      const panel = document.querySelector('.mobile-now-playing-drawer');
      if (
        !panel ||
        panel.inert === open ||
        Number(getComputedStyle(panel).opacity) !== Number(open)
      )
        throw Error('Incorrect settled player state');
      if (open) {
        const compact = panel.querySelector('.lyrics-wrapper');
        if (!compact?.querySelector('.now-text') || compact.children.length > 25)
          throw Error('Expected a bounded preview around the current lyric');
      }
      return Math.round(longest);
    };
    return [await measure(true), await measure(false), await measure(true), await measure(false)];
  });
  console.log('Player open, close, reopen, close. Max rAF interval in ms', gaps);
  // The compact player only mounts offscreen lines on manual scroll.
  await page.locator('.mini-song-info').click();
  const lyrics = page.locator('.lyrics-wrapper');
  await lyrics.dispatchEvent('wheel');
  await lyrics.locator('#lyric-line-179').waitFor({ state: 'attached' });
  assert.equal(await lyrics.locator('.lyric-line').count(), 180);
  await page.evaluate(() =>
    window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'commit' }))
  );
  await page.locator('.mobile-now-playing-drawer.parked').waitFor({ state: 'attached' });
  await page.waitForFunction(
    (at) => window.testAudio.getCurrentSound().currentTime > at + 1,
    clock
  );
  await checkPlayerInterruptions(page, shot);
  // Inspect the return path, including the last frame before the real thumbnail takes over.
  const back = (phase, progress = 0) =>
    page.evaluate(
      ([phase, progress]) =>
        window.dispatchEvent(Object.assign(new Event('haru-back'), { phase, progress, edge: 0 })),
      [phase, progress]
    );
  const freezeReturn = async (selector) => {
    await page.waitForFunction(
      (selector) => {
        const image = document.querySelector(selector);
        if (!image?.getAnimations().length) return false;
        const duration = image.getAnimations()[0].effect.getTiming().duration;
        const targets = [
          image,
          ...document.querySelectorAll(
            selector === '.player-return'
              ? '.mobile-now-playing-drawer, .mini-song-cover'
              : '.home-list-card .aspect-square'
          )
        ];
        window.returnAnimations = targets
          .flatMap((el) => el.getAnimations({ subtree: true }))
          .filter(
            (a) =>
              a.effect.getTiming().duration === duration && a.effect.getTiming().fill !== 'none'
          );
        for (const animation of window.returnAnimations) animation.pause();
        return true;
      },
      selector,
      { timeout: 2000 }
    );
  };
  const sample = (image, target, progress) =>
    page.evaluate(
      ([image, target, progress]) => {
        for (const a of window.returnAnimations)
          a.currentTime = a.effect.getTiming().duration * progress;
        const box = (selector) => {
          const el = document.querySelector(selector);
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return {
            x: rect.x,
            y: rect.y,
            w: rect.width,
            h: rect.height,
            radius: (parseFloat(style.borderTopLeftRadius) * rect.width) / el.offsetWidth,
            opacity: Number(style.opacity)
          };
        };
        return [box(image), box(target)];
      },
      [image, target, progress]
    );
  const resume = () =>
    page.evaluate(() => {
      for (const a of window.returnAnimations) a.play();
      window.returnAnimations = [];
    });
  const aligned = (a, b) =>
    ['x', 'y', 'w', 'h', 'radius'].every((key) => Math.abs(a[key] - b[key]) < 1);
  await page.locator('.mini-song-info').click();
  await page.waitForTimeout(480);
  await page.getByRole('button', { name: '收起播放页面' }).click();
  await page.waitForFunction(
    () => document.querySelector('.player-return')?.getAnimations()[0]?.currentTime > 90
  );
  const sameFlight = await page.evaluate(async () => {
    const image = document.querySelector('.player-return');
    const motion = image.getAnimations()[0];
    document.querySelector('.mini-song-info').click();
    await Promise.resolve();
    await motion.ready;
    return image.isConnected && motion.playbackRate < 0;
  });
  assert.ok(sameFlight, 'reopening during dismissal must reverse the moving image in place');
  await page.locator('.player-return').waitFor({ state: 'detached', timeout: 1500 });
  assert.equal(await page.locator('.mobile-now-playing-drawer').evaluate((el) => el.inert), false);
  for (const [selector, source, target] of [
    ['.player-return', '.ios-layout-container .cover-container', '.mini-song-cover'],
    ['img.haru-art-flight', '.hero-content .cover-container', '.home-list-card .aspect-square']
  ]) {
    await back('start');
    await back('progress', 0.55);
    const original = await page.locator(source).first().boundingBox();
    await back('commit');
    await freezeReturn(selector);
    const [first] = await sample(selector, target, 0);
    assert.ok(
      Math.abs(original.x - first.x) < 1 && Math.abs(original.y - first.y) < 1,
      'return should begin at the predictive back position'
    );
    const [moving, hidden] = await sample(selector, target, 0.35);
    assert.ok(
      moving.radius > 1 && moving.opacity > 0.9 && hidden.opacity === 0,
      'only the rounded moving cover should be visible'
    );
    if (selector === '.player-return') {
      const labels = await page
        .locator('.ios-layout-container > .flex-1, .unified-controls')
        .evaluateAll((nodes) => nodes.map((el) => Number(getComputedStyle(el).opacity)));
      assert.ok(
        labels.length && labels.every((alpha) => alpha < 0.01),
        'labels fade before covers meet'
      );
    }
    await shot(selector === '.player-return' ? 'return-player' : 'return-album');
    if (selector === '.player-return') {
      assert.equal(
        await page.locator(selector).evaluate((el) => getComputedStyle(el).maskImage),
        'none'
      );
      const [near, mini] = await sample(selector, target, 0.6);
      assert.ok(near.opacity > 0.99 && mini.opacity === 0, 'no second cover before landing');
    }
    const [last, end] = await sample(selector, target, 1);
    assert.ok(aligned(last, end) && end.opacity === 1, JSON.stringify({ last, end }));
    await resume();
    await page.locator(selector).waitFor({ state: 'detached', timeout: 1500 });
    const settled = await page.locator(target).first().boundingBox();
    assert.ok(
      Math.abs(settled.y - end.y) < 1,
      'target must not shift when the moving artwork is removed'
    );
  }
  console.log(
    'Predictive player and album returns retained position, corners and a single visible cover'
  );
  if (!apk) {
    const firstKey = await page.evaluate(async () => {
      const { MusicSourcePluginStore: store } = await window.loadModule(
        '/services/musicSource/pluginStore.ts'
      );
      for (let i = 0; i < 35; i++) {
        const script =
          "module.exports = { platform: '网易云音乐', getMediaSource: async () => ({url:'https://example.org/" +
          i +
          ".wav'}) }";
        await store.installFromSource(script, { name: 'Demo ' + i });
      }
      const plugins = store.getPlugins();
      if (plugins.length !== 35 || plugins.some((p) => p.source))
        throw Error('Storage did not split scripts from settings');
      const key = 'plugin:' + plugins[0].id;
      const { useSettingsStore } = await window.loadModule('/store/modules/settings.ts');
      useSettingsStore().setSetData({ enabledMusicSources: [key] });
      return key;
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.home-list-card, .music-list-page').first().waitFor();
    const hit = await page.evaluate(async () => {
      const { resolveSong } = await window.loadModule('/services/musicSource/resolver.ts');
      return (
        await resolveSong({ id: 128, name: '示例', ar: [], source: 'netease' }, { force: true })
      )?.providerKey;
    });
    assert.equal(hit, firstKey);
    console.log('35 installed scripts, cold reload, first source playback lookup passed');
  }
  // Production bundles include both artist and playlist styles even when
  // those routes have not been visited. Their ambience belongs on the cover.
  const rootStyle = await page.evaluate(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.add('dark');
    const { opacity, mixBlendMode } = getComputedStyle(root);
    root.classList.toggle('dark', wasDark);
    return { opacity, mixBlendMode };
  });
  assert.deepEqual(rootStyle, { opacity: '1', mixBlendMode: 'normal' });
  assert.deepEqual(errors, []);
} catch (e) {
  await shot('failure');
  console.log((await page.locator('body').innerText()).slice(-380), errors);
  throw e;
} finally {
  await browser.close();
}
