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
