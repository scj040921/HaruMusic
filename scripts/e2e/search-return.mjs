import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({
  headless: true,
  channel: 'msedge',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio']
});
const dir = 'artifacts/glow-review';
mkdirSync(dir, { recursive: true });
const base = process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5186/';
try {
  const page = await browser.newPage({
    ...(process.env.RECORD_SEARCH
      ? { recordVideo: { dir, size: { width: 396, height: 858 } } }
      : {}),
    isMobile: true,
    hasTouch: true,
    viewport: { width: 396, height: 858 }
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__loadTestModule = (path) =>
      import(
        performance
          .getEntriesByType('resource')
          .filter((e) => new URL(e.name).pathname === path)
          .at(-1)?.name || path
      );
    window.CapacitorCustomPlatform = { name: 'android' };
    window.Capacitor = {
      nativeCallback: () => 'stub',
      nativePromise: async () => ({}),
      PluginHeaders: [
        {
          name: 'HaruMedia',
          methods: [
            { name: 'update', rtype: 'promise' },
            { name: 'addListener', rtype: 'callback' },
            { name: 'removeListener', rtype: 'promise' }
          ]
        }
      ]
    };
    sessionStorage.setItem('haru-intro-seen', '1');
    localStorage.setItem('disclaimer_agreed_timestamp', '1');
  });
  const albums = Array.from({ length: 8 }, (_, i) => {
    const color = ['#22508c', '#ec794a', '#437550', '#3b365f', '#ac2731', '#645959'][i % 6];
    const name = ['海边的风', 'Days of Summer', '绿洲', 'Night Train', '日落之前', '失重'][i % 6];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" fill="${color}"/><circle cx="${110 + (i % 5) * 45}" cy="161" r="110" fill="#ffedaf"/><path d="M0 170L400 320V400H0Z" fill="#1c293c"/><text x="38" y="350" fill="white" font-size="35">${name}</text></svg>`;
    return {
      id: i + 1,
      name,
      picUrl: 'data:image/svg+xml,' + encodeURIComponent(svg),
      artists: [{ name: 'HaruMusic' }],
      size: 10
    };
  });
  await page.route('http://127.0.0.1:30488/**', async (r) => {
    const { pathname, searchParams } = new URL(r.request().url());
    const json = {
      code: 200,
      service: 'harumusic',
      result: { songs: [] },
      artists: [],
      albums: []
    };
    if (pathname === '/cloudsearch') {
      searches++;
      json.result = { albums: albums.map((a) => ({ ...a, artist: a.artists[0] })) };
    }
    if (pathname === '/album') {
      json.album = { ...albums[Number(searchParams.get('id')) - 1], artist: { name: 'HaruMusic' } };
      json.songs = [];
      await new Promise((resolve) => setTimeout(resolve, 640));
    }
    return r.fulfill({ json });
  });
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.png' });
  let searches = 0;
  page.setDefaultTimeout(5500);
  await page.goto(base + '#/mobile-search-result?keyword=HaruMusic&type=10', {
    waitUntil: 'domcontentloaded'
  });
  await page.addStyleTag({
    content:
      '#user-devtools,#__vue-devtools-container__{display:none!important} :root {--safe-area-inset-top:48px!important; --safe-area-inset-bottom:22px!important}'
  });
  const results = page.locator('.result-content');
  const selected = page.locator('.search-item .aspect-square').nth(2);
  await results.waitFor();
  await page.evaluate(async (cover) => {
    const { usePlayerCoreStore } = await window.__loadTestModule('/store/modules/playerCore.ts');
    usePlayerCoreStore().playMusic = {
      id: 'fixture',
      name: '等一场日落',
      source: 'local',
      picUrl: cover,
      ar: [{ name: 'HaruMusic' }]
    };
    const hook = await window.__loadTestModule('/hooks/MusicHook.ts');
    await new Promise((r) => setTimeout(r, 500));
    hook.allTime.value = 240;
    hook.nowTime.value = 76;
  }, albums[0].picUrl);
  const mini = page.locator('.mobile-mini-controls');
  await mini.waitFor();
  await page.waitForTimeout(450);
  await shot('list');
  const viewport = await results.boundingBox();
  assert.ok(
    Math.abs(viewport.y + viewport.height - page.viewportSize().height) < 2,
    JSON.stringify(viewport)
  );
  const line = await page.locator('.mini-progress').boundingBox();
  assert.ok(Math.abs(line.x - (await page.locator('.mini-song-title').boundingBox()).x) < 1);
  const bar = await mini.boundingBox();
  assert.ok(line.y + line.height < bar.y + bar.height - 2);
  const back = (phase, progress = 0) =>
    page.evaluate((data) => window.dispatchEvent(Object.assign(new Event('haru-back'), data)), {
      phase,
      progress,
      edge: 0
    });
  const flight = page.locator('img.haru-art-flight');
  const settle = () => flight.waitFor({ state: 'detached' });
  for (const [index, offset] of [165, -98, 30].entries()) {
    await selected.evaluate((el, offset) => {
      const pane = el.closest('.result-content');
      pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top - offset;
    }, offset);
    await page.waitForTimeout(350);
    const start = await selected.boundingBox();
    await page.touchscreen.tap(180, Math.round(start.y + 175));
    await flight.waitFor();
    await shot('open-' + index);
    if (index !== 2) {
      await settle();
      await page.waitForTimeout(490);
      await shot('detail-' + index);
      if (index === 1) {
        await back('start');
        await back('progress', 0.56);
        await back('cancel');
        await page.waitForTimeout(300);
        assert.ok(await page.locator('.music-list-page').isVisible());
        await back('start');
        await back('progress', 0.72);
        await back('commit', 1);
      } else await page.goBack();
    } else await page.goBack();
    await results.waitFor();
    await flight.waitFor();
    await page.waitForTimeout(105);
    await shot('back-' + index);
    await settle();
    const end = await selected.boundingBox();
    assert.ok(Math.abs(start.y - end.y) < 1, JSON.stringify({ start, end }));
    assert.equal(searches, 1);
    await shot('returned-' + index);
    console.log('restored', index, start.y, end.y);
  }
  assert.deepEqual(errors, []);
  const video = page.video();
  await page.close();
  if (video) await video.saveAs(dir + '/routes.webm');
} finally {
  await browser.close();
}
