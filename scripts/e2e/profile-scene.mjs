// Opt-in diagnostics, not a pass/fail FPS threshold. Use the same host, rate and viewport.
export async function profileScene(page, scene) {
  const session = await page.context().newCDPSession(page);
  const rate = Number(process.env.PROFILE_CPU);
  const metrics = async () =>
    Object.fromEntries(
      (await session.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])
    );
  await session.send('Performance.enable');
  await session.send('Emulation.setCPUThrottlingRate', { rate });
  try {
    if (scene === 'lyrics')
      await page.evaluate(async () => {
        const { audioService } = await window.__loadTestModule('/services/audioService.ts');
        const { usePlayerCoreStore } = await window.__loadTestModule(
          '/store/modules/playerCore.ts'
        );
        window.profileAudio = audioService.getCurrentSound();
        window.profileCore = usePlayerCoreStore();
        await window.profileAudio.play();
        window.profileCore.isPlay = true;
      });
    await page.waitForTimeout(500);
    const before = await metrics();
    const result = await page.evaluate(async (scene) => {
      const host = document.querySelector('.mobile-edge-scroll');
      const albums = document.querySelectorAll('.album-shelf:first-of-type .case');
      const lens = document.querySelector('.mobile-bottom-menu');
      const refraction = lens && getComputedStyle(lens).backdropFilter.includes('glass-');
      if (scene === 'scroll' && !refraction) throw Error('Missing live glass filter');
      const gaps = [];
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      let start = await frame(),
        prev = start,
        next = 0;
      while (prev - start < 3600) {
        if (scene === 'album' && prev - start >= next * 450) albums[++next % albums.length].click();
        if (scene === 'scroll')
          host.scrollTop = 600 + Math.sin(((prev - start) * Math.PI) / 900) * 410;
        const stamp = await frame();
        gaps.push(stamp - prev);
        prev = stamp;
      }
      if (
        scene === 'lyrics' &&
        (!window.profileCore.isPlay ||
          window.profileAudio.paused ||
          !document.querySelector('.lyric-particles.ready'))
      )
        throw Error('Missing particle playback');
      gaps.sort((a, b) => a - b);
      return {
        refraction,
        frames: gaps.length,
        // rAF timestamps are rounded to tenths of a millisecond.
        over120Budget: gaps.filter((t) => t > 1000 / 120 + 0.1).length,
        over60Budget: gaps.filter((t) => t > 1000 / 60 + 0.1).length,
        over25: gaps.filter((t) => t > 25).length,
        p95: Number(gaps[Math.floor(gaps.length * 0.95)].toFixed(1)),
        max: Math.round(gaps.at(-1))
      };
    }, scene);
    const after = await metrics();
    for (const key of ['TaskDuration', 'ScriptDuration', 'LayoutCount', 'RecalcStyleCount'])
      result[key] = Math.round((after[key] - before[key]) * (key.endsWith('Duration') ? 1000 : 1));
    console.log('PROFILE', scene, rate, JSON.stringify(result));
  } finally {
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await session.detach();
    if (scene === 'lyrics')
      await page.evaluate(() => {
        window.profileAudio.pause();
        window.profileCore.isPlay = false;
        window.profileAudio.currentTime = 9.5;
        delete window.profileAudio;
        delete window.profileCore;
      });
  }
}

// Opt-in coverage of the interactions exercised by a complete UI run, including
// teleported sheets, keyboard input, gestures and route changes. Avoid layout
// reads in the sampler. Screenshots and navigation may inflate these intervals.
export async function monitorInteractions(context) {
  const results = [];
  await context.exposeBinding('__reportInteraction', (_, sample) => results.push(sample));
  await context.addInitScript(() => {
    let current;
    let raf = 0;
    function finish() {
      cancelAnimationFrame(raf);
      raf = 0;
      if (current?.times.length) window.__reportInteraction(current);
      current = undefined;
    }
    function frame(stamp) {
      if (!current) return;
      if (current.previous !== undefined) current.times.push(stamp - current.previous);
      current.previous = stamp;
      if (stamp < current.until) raf = requestAnimationFrame(frame);
      else finish();
    }
    function begin(event) {
      if (document.hidden) return;
      const target = event.target instanceof Element ? event.target.closest('button,[role],a') || event.target : null;
      const name = event.type + ' ' + (target?.classList[0] || target?.localName || '');
      if (!current) {
        current = { route: location.hash.split('?')[0], events: [], times: [] };
        raf = requestAnimationFrame(frame);
      }
      if (!current.events.includes(name)) current.events.push(name);
      current.until = performance.now() + 460;
    }
    for (const type of ['pointerdown','pointerup','pointercancel','keydown','click','scroll','hashchange','resize','haru-back','animationstart','transitionrun']) {
      window.addEventListener(type, begin, { capture:true, passive:true });
    }
    window.addEventListener('pagehide', finish);
  });
  return async () => {
    await new Promise(resolve => setTimeout(resolve, 550));
    for (const { route, events, times } of results) {
      times.sort((a,b)=>a-b);
      console.log('INTERACTION', JSON.stringify({
        route, events, frames: times.length,
        over120Budget: times.filter(t=>t>1000 / 120 + 0.1).length,
        p95: +times[Math.floor(times.length * 0.95)].toFixed(1),
        max: +times.at(-1).toFixed(1)
      }));
    }
  };
}
