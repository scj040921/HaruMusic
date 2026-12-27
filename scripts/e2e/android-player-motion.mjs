import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({
  userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Mobile Safari/537.36',
  viewport: { width: 412, height: 915 },
  isMobile: true,
  hasTouch: true
});
const dir = 'artifacts/android-motion/player-regression';
mkdirSync(dir, { recursive: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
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
  await page.route('http://127.0.0.1:30488/**', (r) =>
    r.fulfill({
      json: { code: 200, service: 'harumusic', artists: [], albums: [], result: { songs: [] } }
    })
  );
  await page.goto(process.env.LYRIC_TEST_URL || 'http://127.0.0.1:5186/', {
    waitUntil: 'domcontentloaded'
  });
  await page.waitForSelector('.mobile-bottom-menu');
  await page.addStyleTag({ content: '#__vue-devtools-container__{display:none!important}' });
  await page.evaluate(async () => {
    const load = (path) =>
      import(
        performance
          .getEntriesByType('resource')
          .filter((e) => new URL(e.name).pathname === path)
          .at(-1)?.name || path
      );
    const { usePlayerStore } = await load('/store/modules/player.ts');
    const { usePlayerCoreStore } = await load('/store/modules/playerCore.ts');
    const h = await load('/hooks/MusicHook.ts');
    window.__loadMotionHook = () => h;
    const core = usePlayerCoreStore();
    window.player = usePlayerStore();
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#36685d"/><circle cx="180" cy="220" r="170" fill="#b9b989"/><path d="M0 500 500 220 500 500" fill="#202e40"/></svg>';
    const picUrl = 'data:image/svg+xml,' + encodeURIComponent(svg);
    const texts = [
      '在风吹来的那天',
      '你说要去海边',
      '把夏天藏进唱片',
      '夕阳落在我的肩',
      '沿着浪花的弧线'
    ];
    const lines = Array.from({ length: 180 }, (_, i) => {
      const text = texts[i % texts.length];
      return {
        text,
        hasWordByWord: true,
        trText: '',
        startTime: i * 3000,
        duration: 3000,
        words: Array.from(text, (word, j) => ({
          word,
          text: word,
          startTime: i * 3000 + j * 350,
          duration: 350
        }))
      };
    });
    const times = lines.map((_, i) => i * 3);
    core.playMusic = {
      id: 'test-long',
      source: 'local',
      name: '日落航线',
      picUrl,
      ar: [{ name: 'HaruMusic' }],
      lyric: { lrcArray: lines, lrcTimeArray: times, hasWordByWord: true }
    };
    await new Promise((r) => setTimeout(r, 350));
    h.lrcArray.value = lines;
    h.lrcTimeArray.value = times;
    h.nowIndex.value = 88;
    h.nowTime.value = 264.5;
  });
  await page.waitForSelector('.mini-song-cover img');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.MOTION_CPU || 2) });
  const rows = await page.evaluate(async () => {
    const result = [];
    let phase = 'init',
      mark = 0,
      last = performance.now();
    let ref,
      serial = 0,
      frame;
    const query = (s) => document.querySelector(s);
    const sample = () => {
      const t = performance.now(),
        d = query('.mobile-now-playing-drawer'),
        cover = d?.querySelector('.cover-container'),
        box = cover?.getBoundingClientRect();
      if (cover && ref !== cover) {
        ref = cover;
        serial++;
      }
      result.push({
        phase,
        ms: Math.round(t - mark),
        dt: Number((t - last).toFixed(2)),
        alpha:
          d?.offsetHeight && getComputedStyle(d).visibility !== 'hidden'
            ? +getComputedStyle(d).opacity
            : 0,
        width: Math.round(box?.width || 0),
        top: Math.round(box?.top || 0),
        id: serial,
        words: d?.querySelectorAll('.lyric-word').length || 0
      });
      last = t;
      frame = requestAnimationFrame(sample);
    };
    const segment = async (name, open, period) => {
      phase = name;
      mark = performance.now();
      window.player.setMusicFull(open);
      await new Promise((resolve) => setTimeout(resolve, period));
    };
    sample();
    await segment('first', true, 760);
    await segment('exit', false, 600);
    await segment('again', true, 620);
    await segment('close', false, 600);
    await segment('up', true, 120);
    await segment('down', false, 80);
    await segment('return', true, 630);
    cancelAnimationFrame(frame);
    return result;
  });
  writeFileSync(dir + '/frames.json', JSON.stringify(rows, null, 2));
  for (const key of new Set(rows.map((r) => r.phase))) {
    const a = rows.filter((r) => r.phase === key);
    console.log(
      key,
      'gap',
      Math.max(...a.map((r) => r.dt)),
      'p95',
      a.map((r) => r.dt).sort((x,y) => x-y)[Math.floor(a.length * 0.95)],
      'over120Budget',
      a.filter((r) => r.dt > 1000 / 120 + 0.1).length + '/' + a.length,
      'node',
      a.at(-1).id,
      'words',
      a.at(-1).words,
      't/opacity/width',
      a
        .filter((r, i) => i < 5 || i === a.length - 1)
        .map((r) => [r.ms, Math.round(r.alpha * 100), r.width].join('/'))
        .join(' ')
    );
  }
  await page.screenshot({ path: dir + '/open.png' });
  // Check geometry, not a machine-dependent FPS threshold. A stale fade or
  // remounted drawer cannot preserve this relationship during a reversal.
  const first = rows.filter((r) => r.phase === 'first').at(-1);
  const mini = await page
    .locator('.mini-song-cover')
    .evaluate((e) => e.getBoundingClientRect().width);
  assert.equal(first.alpha, 1);
  assert.ok(first.words > 0 && first.words <= 10);
  assert.ok(
    rows.every((r) => r.id <= 1),
    'reopening rebuilt the player'
  );
  for (const phase of ['first', 'exit', 'again', 'close', 'up', 'down', 'return']) {
    const part = rows.filter((r) => r.phase === phase);
    assert.ok(part.length, phase);
    for (const r of part) {
      if (r.alpha <= 0 || r.alpha >= 1) continue;
      assert.ok(Math.abs(r.width - (mini + (first.width - mini) * r.alpha)) < 6, JSON.stringify(r));
    }
  }
  assert.equal(rows.at(-1).alpha, 1);
  assert.equal(await page.locator('.haru-art-flight').count(), 0);
  // Reproduce a short edge swipe with the final progress and commit in
  // the same task. A disappearing/reappearing drawer must fail this check.
  const handoff = await page.evaluate(async () => {
    const surface = document.querySelector('.mobile-now-playing-drawer');
    const back = (phase, progress = 0) =>
      window.dispatchEvent(Object.assign(new Event('haru-back'), { phase, progress, edge: 1 }));
    const pose = () => {
      const style = getComputedStyle(surface);
      return {
        alpha: Number(style.opacity),
        width: surface.getBoundingClientRect().width,
        radius: parseFloat(style.borderRadius),
        clip: style.clipPath
      };
    };
    back('start');
    back('progress', 0.16);
    const frames = [pose()];
    back('commit');
    for (let i = 0; i < 120 && !surface.classList.contains('parked'); i++) {
      await new Promise(requestAnimationFrame);
      frames.push(pose());
    }
    return frames;
  });
  writeFileSync(dir + '/handoff.json', JSON.stringify(handoff, null, 2));
  assert.ok(handoff[0].radius > 0 && handoff[0].width < 412);
  for (let i = 1; i < handoff.length; i++) {
    const f = handoff[i];
    assert.equal(f.clip, 'none');
    assert.ok(f.alpha <= handoff[i - 1].alpha + 0.001, 'player flashed during return');
    if (f.alpha > 0) assert.ok(Math.abs(f.width - handoff[0].width) < 1, 'gesture pose was lost');
  }
  assert.equal(handoff.at(-1).alpha, 0);
  await page.locator('.mini-song-info').click();
  await page.waitForTimeout(600);
  await page.evaluate(async () => {
    const h = await window.__loadMotionHook();
    h.nowIndex.value = 92;
  });
  await page.waitForSelector('#lyric-line-92 .lyric-word', { timeout: 2000 });
  assert.equal(await page.locator('#lyric-line-88 .lyric-word').count(), 0);
  const compact = page.locator('.lyrics-wrapper');
  assert.ok((await compact.locator('.lyric-line').count()) <= 25);
  for (const idx of [93, 94, 95, 165, 0, 179, 88]) {
    await page.evaluate((i) => {
      window.__loadMotionHook().nowIndex.value = i;
    }, idx);
    await page.waitForFunction(
      (i) => {
        const line = document.getElementById('lyric-line-' + i);
        if (!line?.classList.contains('now-text')) return false;
        const rect = line.getBoundingClientRect();
        const host = line.parentElement.getBoundingClientRect();
        return Math.abs(rect.top + rect.height / 2 - host.top - host.height / 2) < 2;
      },
      idx,
      { timeout: 1800 }
    );
  }
  const y = await compact.locator('.now-text').evaluate((line) => line.getBoundingClientRect().y);
  await compact.dispatchEvent('touchstart', {
    touches: [{ identifier: 1, clientX: 100, clientY: 520 }]
  });
  await compact.dispatchEvent('touchend', { touches: [] });
  assert.equal(await compact.locator('.lyric-line').count(), 180);
  assert.ok(
    Math.abs(
      (await compact.locator('.now-text').evaluate((line) => line.getBoundingClientRect().y)) - y
    ) < 3
  );
  // Deliberately resolve the previous cover last. The active image should never
  // become blank or change back to that earlier song.
  let resolveSlow;
  const slow = new Promise((r) => (resolveSlow = r));
  const imgUrl = 'https://p1.music.126.net/';
  await page.route(imgUrl + '**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/old.jpg' && url.searchParams.get('param') === '1024y1024') await slow;
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><rect width="480" height="480" fill="#36685d"/></svg>'
    });
  });
  const switchCover = (name) =>
    page.evaluate((url) => (window.player.playMusic.picUrl = url), imgUrl + name + '.jpg');
  const loaded = (suffix) =>
    page.waitForFunction(
      (s) => {
        const img = document.querySelector('.ios-layout-container .cover-image img');
        return img?.naturalWidth && img.src.endsWith(s);
      },
      suffix,
      { timeout: 3000 }
    );
  await switchCover('old');
  try {
    await loaded('old.jpg?param=100y100');
    await switchCover('new');
    await loaded('new.jpg?param=1024y1024');
  } finally {
    resolveSlow();
  }
  await page.waitForTimeout(250);
  assert.ok(
    (await page.locator('.ios-layout-container .cover-image img').getAttribute('src')).endsWith(
      'new.jpg?param=1024y1024'
    )
  );
  await page.keyboard.press('Escape');
  await page.locator('.mobile-now-playing-drawer').waitFor({ state: 'hidden', timeout: 1500 });
  assert.equal(await page.getByRole('dialog', { name: '正在播放' }).count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
