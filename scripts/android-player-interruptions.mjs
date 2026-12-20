import assert from 'node:assert/strict';

// Run inside the playing Android fixture. Sample on the same document timeline
// so Playwright round trips cannot advance the animation between comparisons.
export async function checkPlayerInterruptions(page, shot) {
  const samples = await page.evaluate(async () => {
    const drawer = document.querySelector('.mobile-now-playing-drawer');
    const mini = document.querySelector('.mini-song-info');
    const frame = () => new Promise(requestAnimationFrame);
    const wait = async (ms) => {
      const begin = performance.now();
      do {
        await frame();
      } while (performance.now() - begin < ms);
    };
    const back = (phase, progress = 0, edge = 0) =>
      window.dispatchEvent(Object.assign(new Event('haru-back'), { phase, progress, edge }));
    const measure = () => {
      const cover =
        document.querySelector('.player-return') || drawer.querySelector('.cover-container');
      const rect = cover.getBoundingClientRect();
      const css = getComputedStyle(drawer);
      const anims = drawer
        .getAnimations()
        .filter((a) => a.effect.getKeyframes().some((f) => 'opacity' in f));
      if (anims.length > 1) throw Error('Two animations are driving drawer opacity');
      return {
        alpha: Number(css.opacity),
        x: rect.left,
        y: rect.top,
        width: rect.width,
        radius:
          (parseFloat(getComputedStyle(cover).borderTopLeftRadius) * rect.width) /
          cover.offsetWidth,
        clip: css.clipPath,
        bar: Number(getComputedStyle(mini.closest('.mobile-play-bar')).opacity)
      };
    };
    const pairs = [];
    const check = async (name, action) => {
      const before = measure();
      action();
      await Promise.resolve();
      pairs.push({ name, before, after: measure() });
    };
    mini.click();
    await wait(64);
    await check('press back while opening', () => back('start'));
    back('progress', 0.44);
    const held = measure();
    await wait(90);
    pairs.push({ name: 'hold progress', before: held, after: measure() });
    back('cancel');
    await wait(24);
    await check('resume from opposite edge', () => back('start', 0, 1));
    back('progress', 0.52, 1);
    await check('commit during open', () => back('commit'));
    await wait(430);
    if (!drawer.inert || !drawer.classList.contains('parked'))
      throw Error('interrupted open did not close');
    mini.click();
    await wait(410);
    back('start');
    back('progress', 0.82);
    back('cancel');
    await wait(22);
    await check('restart while cancelling', () => back('start', 0, 1));
    back('progress', 0.6, 1);
    back('commit');
    await wait(98);
    const moving = document.querySelector('.player-return');
    if (!moving) throw Error('gesture did not hand off the cover');
    await check('reopen after predictive commit', () => mini.click());
    if (!moving.isConnected) throw Error('reopening replaced the live image');
    await wait(22);
    await check('swipe during reverse', () => back('start'));
    back('progress', 0.65);
    await check('cancel reverse', () => back('cancel'));
    await wait(600);
    if (drawer.inert || measure().clip !== 'none' || measure().alpha !== 1)
      throw Error('stale clip after reversal');
    for (let i = 0; i < 6; i++) {
      await check('rapid close ' + i, () => back('commit'));
      await wait(42 + i * 6);
      await check('rapid open ' + i, () => mini.click());
      await wait(28 + i * 4);
      if (document.querySelectorAll('.player-return').length > 1) throw Error('duplicate cover');
    }
    await wait(620);
    if (drawer.inert || measure().alpha !== 1 || document.querySelector('.player-return'))
      throw Error('rapid toggle did not settle');
    // A button/keyboard close can win before Android sends its final commit.
    // The delayed event must not close the player which the user just reopened.
    back('start');
    back('progress', 0.42);
    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(64);
    if (!drawer.inert) throw Error('keyboard dismissal did not interrupt gesture');
    mini.click();
    await wait(32);
    await check('ignore stale commit', () => back('commit'));
    await wait(520);
    if (drawer.inert || measure().clip !== 'none' || measure().alpha !== 1)
      throw Error('stale commit closed the new player');
    back('start');
    back('progress', 0.7);
    return pairs;
  });
  await shot('player-regrab');
  await page.evaluate(() =>
    window.dispatchEvent(Object.assign(new Event('haru-back'), { phase: 'commit' }))
  );
  await page.waitForFunction(
    () =>
      document.querySelector('.mobile-now-playing-drawer.parked') &&
      !document.querySelector('.player-return, .haru-art-flight') &&
      getComputedStyle(document.querySelector('.mobile-play-bar')).opacity === '1'
  );
  for (const { name, before, after } of samples) {
    for (const key of ['alpha', 'bar', 'x', 'y', 'width', 'radius']) {
      const tolerance = ['alpha', 'bar'].includes(key) ? 0.01 : 1;
      assert.ok(
        Math.abs(before[key] - after[key]) < tolerance,
        name + ' jumped ' + key + ': ' + JSON.stringify({ before, after })
      );
    }
    if (name === 'hold progress' || name === 'reopen after predictive commit')
      assert.ok(after.radius > 1, name);
    if (name === 'restart while cancelling') assert.equal(before.clip, after.clip);
  }
  console.log(
    'Rapid player toggles and predictive back passed:',
    samples.length,
    'continuity checks'
  );
}
