import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const dir = 'artifacts/shelf-review';
mkdirSync(dir, { recursive: true });
const base = process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5186/';
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 396, height: 858 }
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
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
  const albums = Array.from({ length: 30 }, (_, i) => {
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
  await page.route('http://127.0.0.1:30488/**', (r) => {
    const { pathname, searchParams } = new URL(r.request().url());
    const json = {
      code: 200,
      service: 'harumusic',
      result: { songs: [] },
      artists: [],
      albums: []
    };
    if (pathname === '/playlist/catlist')
      json.sub = ['综艺', '流行', '怀旧', '清晨', '华语', '爵士', '电子'].map((name) => ({ name }));
    if (pathname === '/top/playlist') json.playlists = albums;
    if (pathname === '/album/new') json.albums = searchParams.get('offset') === '0' ? albums : [];
    return r.fulfill({ json });
  });
  const shot = (name) => page.screenshot({ path: dir + '/' + name + '.png' });
  await page.goto(base + '#/list', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({
    content:
      '#__vue-devtools-container__{display:none!important} :root{--safe-area-inset-top:38px!important}'
  });
  await page.locator('.playlist-editorial-grid img').first().waitFor();
  const scroll = async (top) => {
    await page.locator('.mobile-edge-scroll').evaluate((e, t) => (e.scrollTop = t), top);
    await page.waitForTimeout(550);
  };
  await scroll(600);
  if (process.env.PROFILE_CPU) {
    await (await import('./profile-scene.mjs')).profileScene(page, 'scroll');
    await scroll(600);
  }
  await shot('list-down');
  const lens = page.locator('.mobile-bottom-menu');
  await lens.locator('feImage').waitFor({ state: 'attached' });
  assert.match(await lens.evaluate((e) => getComputedStyle(e).backdropFilter), /url\(.*glass-/);
  const first = page.locator('.category-choice').first();
  const down = await first.boundingBox();
  console.log('pinned category', down);
  assert.ok(down.y >= 38 && down.y < 78);
  await scroll(468);
  const header = await page.locator('.mobile-header').boundingBox();
  const up = await first.boundingBox();
  await shot('list-up');
  assert.ok(up.y >= header.y + header.height);
  await page.evaluate(() => (location.hash = '/album'));
  await page.locator('.album-shelf img').first().waitFor();
  await page.waitForTimeout(700);
  await shot('album');
  if (process.env.PROFILE_CPU) {
    await (await import('./profile-scene.mjs')).profileScene(page, 'album');
    await page.waitForTimeout(500);
  }
  const cases = page.locator('.album-shelf').first().locator('.case');
  await cases.nth(2).click();
  await page.waitForTimeout(82);
  await shot('turning');
  await page.waitForTimeout(600);
  const box = await cases.nth(2).boundingBox();
  assert.ok(Math.abs(box.width - box.height) < 1);
  assert.ok(parseFloat(await cases.nth(2).evaluate((e) => getComputedStyle(e).borderRadius)) < 10);
  await shot('selected');
  await cases.nth(2).press('ArrowLeft');
  await page.waitForTimeout(520);
  assert.equal(await cases.nth(1).getAttribute('aria-pressed'), 'true');
  const cdp = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ['touchStart', 260],
    ['touchMove', 165],
    ['touchEnd', 0]
  ]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x ? [{ x, y: box.y + 60 }] : []
    });
  }
  await page.waitForTimeout(560);
  assert.equal(await cases.nth(2).getAttribute('aria-pressed'), 'true');
  await page.setViewportSize({ width: 340, height: 745 });
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.waitForTimeout(720);
  await shot('compact-dark');
  assert.ok(
    await page.locator('.mobile-edge-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  );
  const last = await cases.last().boundingBox();
  assert.ok(last.x + last.width <= 340);
  assert.ok(
    await cases.evaluateAll((items) =>
      items.every((item) => item.getBoundingClientRect().width >= 44)
    )
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-reduce-motion'));
  await cases.first().click();
  assert.equal(await cases.first().getAttribute('aria-pressed'), 'true');
  assert.equal(await cases.first().evaluate((b) => b.getAnimations({ subtree: true }).length), 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: '网格', exact: true }).click();
  await page.locator('.album-editorial-grid img').first().waitFor();
  await page.getByRole('button', { name: '唱片架', exact: true }).click();
  await page.locator('.album-shelf').first().waitFor();
  await page.locator('.category-choice').nth(1).click();
  await page.waitForFunction(() => location.hash.includes('area=ZH'));
  await page.locator('.album-shelf img').first().waitFor();
  // Navigate again before either the entry or the departure has settled.
  const swap = async (path) => page.evaluate(async (path) => {
    const router = document.getElementById('app').__vue_app__.config.globalProperties.$router;
    await router.push(path);
    await new Promise(requestAnimationFrame);
    const pages = [...document.querySelectorAll('.mobile-content > .mobile-page')];
    return {
      active: pages.filter((p) => !p.inert).length,
      leaving: pages.filter((p) => p.inert && p.hasAttribute('data-scene-leaving')).length
    };
  }, path);
  for (const path of ['/list','/album','/list','/album']) {
    assert.deepEqual(await swap(path), { active: 1, leaving: 1 });
  }
  await page.waitForTimeout(460);
  assert.equal(await page.locator('[data-scene-leaving]').count(), 0);
  assert.equal(await page.locator('.mobile-content > .mobile-page').count(), 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-reduce-motion'));
  assert.deepEqual(await swap('/list'), { active: 1, leaving: 0 });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
