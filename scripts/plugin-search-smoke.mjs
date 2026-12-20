import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5186/';
const browser = await chromium.launch({
  headless: true,
  channel: 'msedge',
  args: ['--autoplay-policy=no-user-gesture-required']
});
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, isMobile: true });
  await page.addInitScript(() => {
    // Simulate older system WebViews that implement cancellation without this helper.
    delete AbortSignal.prototype.throwIfAborted;
    window.CapacitorCustomPlatform = { name: 'android' };
    window.Capacitor = {
      nativeCallback: () => 'fixture-subscription',
      nativePromise: async (name, method) =>
        name === 'App' && method === 'getInfo' ? { version: '0.1.17', build: '1' } : {},
      PluginHeaders: [
        { name: 'HaruMedia', methods: ['update', 'removeListener'].map((name) => ({ name, rtype: 'promise' }))
          .concat({ name: 'addListener', rtype: 'callback' }) },
        { name: 'StatusBar', methods: ['setStyle', 'setOverlaysWebView', 'setBackgroundColor'].map((name) => ({ name, rtype: 'promise' })) },
        { name: 'App', methods: [{ name: 'getInfo', rtype: 'promise' }, { name: 'addListener', rtype: 'callback' }] }
      ]
    };
  });
  let releaseOfficial;
  let releaseOld;
  let releaseMedia;
  let holdNextMedia = true;
  let releaseFlood;
  const pendingFlood = new Promise((resolve) => {
    releaseFlood = resolve;
  });
  const pendingMedia = new Promise((resolve) => { releaseMedia = resolve; });
  const pendingOfficial = new Promise((resolve) => { releaseOfficial = resolve; });
  const pendingOld = new Promise((resolve) => { releaseOld = resolve; });
  const wav = Buffer.alloc(44 + 16000 * 15);
  wav.write('RIFF', 0);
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
  await page.route('http://127.0.0.1:30488/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/__health') return route.fulfill({ json: { service: 'harumusic' } });
    if (url.pathname === '/__http') {
      if (route.request().postDataJSON().url === 'https://sample.invalid/flood') {
        await pendingFlood;
        return route.fulfill({ json: { statusCode: 200, body: {} } }).catch(() => undefined);
      }
      return route.fulfill({ json: { statusCode: 206, headers: { 'content-type': 'audio/wav' } } });
    }
    if (url.pathname === '/__media') {
      if (holdNextMedia) {
        holdNextMedia = false;
        await pendingMedia;
      }
      return route.fulfill({
        body: wav,
        contentType: 'audio/wav',
        headers: { 'Access-Control-Allow-Origin': '*' }
      }).catch(() => undefined);
    }
    if (url.pathname !== '/cloudsearch')
      return route.fulfill({ json: { code: 200, data: [], albums: [], result: { songs: [] } } });
    const keyword = url.searchParams.get('keywords');
    if (keyword === 'first') await pendingOfficial;
    if (keyword === 'obsolete') await pendingOld;
    await route.fulfill({
      json: {
        code: 200,
        result: {
          songs: [
            { id: 17, name: '官方结果 ' + keyword, ar: [{ name: '官方艺人' }], al: { picUrl: '' } }
          ]
        }
      }
    }).catch(() => undefined);
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  if (process.env.HARU_SMOKE_DEBUG) page.on('console', (entry) => console.log(entry.text()));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const skip = page.locator('.intro-skip');
  await skip.click();
  const agreement = page.getByText('我已阅读并同意', { exact: true });
  await agreement.click();
  await agreement.waitFor({ state: 'detached' });

  const installFixture = (name, delay) => ({
    id: name, name, dialect: 'musicfree', enabled: true, order: 0, updatedAt: 1,
    source: `module.exports = {
      platform: "${name}",
      search: async (keyword) => {
        if (${delay}) await new Promise((resolve) => setTimeout(resolve, ${delay}));
        return { data: [{ id: "native", title: "${name} " + keyword, artist: "插件艺人" }] };
      },
      getMediaSource: async (item) => {
        if (item.id !== "native") throw new Error("Expected original catalog ID");
        return { url: "https://sample.invalid/audio.wav" };
      },
      getLyric: async () => ({ lyric: "[00:00.00]Plugin fixture lyrics" })
    };`
  });
  await page.evaluate((plugins) => {
    const globals = document.querySelector('#app').__vue_app__.config.globalProperties;
    const settings = globals.$pinia._s.get('settings').setData;
    settings.musicSourcePlugins = plugins;
    settings.enabledMusicSources = ['netease', ...plugins.map((plugin) => 'plugin:' + plugin.id)];
    settings.musicSourceOrder = [...settings.enabledMusicSources];
  }, [installFixture('快速音源', 0), installFixture('慢速音源', 1500)]);
  const search = (keyword) => page.evaluate((word) => {
    const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router;
      return router.push({ path: '/mobile-search-result', query: { keyword: word, type: 1 } });
  }, keyword);
  await search('first');
  await page.getByText('快速音源 first', { exact: true }).waitFor();
  assert.equal(await page.getByText('官方结果 first', { exact: true }).count(), 0);
  releaseOfficial();
  await page.getByText('官方结果 first', { exact: true }).waitFor();
  await page.getByText('慢速音源 first', { exact: true }).waitFor();
  const names = await page.locator('.result-list .song-item').allTextContents();
  assert.match(names[0], /快速音源 first/);
  await search('obsolete');
  await page.getByText('快速音源 obsolete', { exact: true }).waitFor();
  await search('latest');
  releaseOld();
  await page.getByText('官方结果 latest', { exact: true }).waitFor();
  await page.getByText('慢速音源 latest', { exact: true }).waitFor();
  assert.equal(await page.getByText(/obsolete/).count(), 0);
  const pluginRow = page.locator('.result-list .song-item').filter({
    has: page.getByText('快速音源 latest', { exact: true })
  });
  const play = pluginRow.getByRole('button', { name: '播放 · 快速音源 latest' });
  await play.click();
  await pluginRow.getByRole('button', { name: '取消加载 · 快速音源 latest' }).click();
  await play.waitFor();
  releaseMedia();
  await play.click();
  await page.waitForFunction(() => {
    const { $pinia } = document.querySelector('#app').__vue_app__.config.globalProperties;
    const player = $pinia._s.get('playerCore');
    return player.isPlay && player.playMusic?.source === 'plugin:快速音源' &&
      player.playMusic.lyric?.lrcArray?.[0]?.text === 'Plugin fixture lyrics';
  });
  // A faulty plugin can generate multiple HTTP calls before its first result.
  // Recycle the worker and ensure a later lookup can initialize a clean one.
  const recovery = await page.evaluate(async () => {
    const runnerUrl =
      performance
        .getEntriesByType('resource')
        .find((entry) => new URL(entry.name).pathname.endsWith('/PluginSandboxRunner.ts'))?.name ||
      '/services/musicSource/PluginSandboxRunner.ts';
    const { PluginSandboxRunner } = await import(runnerUrl);
    const runner = new PluginSandboxRunner({
      id: 'flood-fixture',
      name: 'Flood fixture',
      dialect: 'musicfree',
      source: `const axios = require('axios');
      module.exports = {
        search: async keyword => {
          if (keyword === 'flood') await Promise.all(Array.from({ length: 12 },
            () => axios.get('https://sample.invalid/flood')));
          return { data: [{ id: 'recovered', title: 'Recovered' }] };
        },
        getMediaSource: async () => ({ url: 'https://sample.invalid/audio.wav' })
      };`
    });
    try {
      let failure = '';
      try {
        await runner.searchMusic('flood', new AbortController().signal);
      } catch (error) {
        failure = error.message;
      }
      const results = await runner.searchMusic('retry', new AbortController().signal);
      return { failure, results };
    } finally {
      runner.dispose();
    }
  });
  releaseFlood();
  assert.match(recovery.failure, /过多请求/);
  assert.equal(recovery.results[0]?.id, 'recovered');
  assert.deepEqual(errors, []);
  assert.equal(await page.getByRole('button', { name: '单曲' }).getAttribute('aria-pressed'), 'true');
  await mkdir('artifacts/ui-0.1.17', { recursive: true });
  await page.screenshot({
    path: 'artifacts/ui-0.1.17/plugin-search.png',
    style: '#__vue-devtools-container__ { display: none !important }'
  });
  await page.getByRole('button', { name: /搜索.*latest/ }).click();
  assert.equal(await page.locator('.search-input').inputValue(), 'latest');
  console.log('MusicFree sandbox search, stale results, cancel/replay, lyrics and query editing passed.');
} finally {
  await browser.close();
}
