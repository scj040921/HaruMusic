import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  nearestTab,
  springStops,
  stepLiquidSpring,
  stepLyricSpring
} from '../src/renderer/utils/liquidSpring';
import { readLyricConfig, writeLyricConfig } from '../src/renderer/utils/lyricConfig';

afterEach(() => vi.unstubAllGlobals());

it('settles long flights gently and never overshoots the thumbnail on close', () => {
  const expand = springStops(7.4, 4.85);
  const close = springStops(5.1, Math.PI);
  for (const stops of [expand, close]) {
    expect(stops[0]).toBe(0);
    expect(stops.at(-1)).toBe(1);
  }
  expect(Math.max(...expand)).toBeGreaterThan(1);
  expect(Math.max(...expand)).toBeLessThan(1.01);
  expect(close).toEqual([...close].sort((a, b) => a - b));
});

describe('lyric motion', () => {
  it('tracks the same target after a delayed frame as at high refresh rates', () => {
    const delayed = stepLyricSpring(80, 45, 320, 0.2);
    expect(delayed.position).toBeGreaterThan(240);
    expect(delayed.position).toBeLessThan(320);
    for (const hz of [30, 60, 90, 120]) {
      let state = { position: 80, velocity: 45 };
      for (let i = 0; i < hz / 5; i++)
        state = stepLyricSpring(state.position, state.velocity, 320, 1 / hz);
      expect(state.position).toBeCloseTo(delayed.position, 7);
      expect(state.velocity).toBeCloseTo(delayed.velocity, 7);
    }
    const reversed = stepLyricSpring(delayed.position, delayed.velocity, 20, 2);
    expect(reversed.position).toBeCloseTo(20, 6);
    expect(reversed.velocity).toBeCloseTo(0, 5);
  });
});

describe('liquid tab gestures', () => {
  it('preserves position and momentum across display refresh rates and skipped frames', () => {
    const expected = stepLiquidSpring(0, 320, 120, 0.1);
    for (const hz of [30, 60, 90, 120]) {
      let state = { position: 0, velocity: 320 };
      for (let i = 0; i < hz / 10; i++)
        state = stepLiquidSpring(state.position, state.velocity, 120, 1 / hz);
      expect(state.position).toBeCloseTo(expected.position, 7);
      expect(state.velocity).toBeCloseTo(expected.velocity, 7);
    }
  });
  it('settles after reversing a moving spring, even after a background-frame delay', () => {
    let state = { position: 0, velocity: 0 };
    for (let i = 0; i < 8; i++)
      state = stepLiquidSpring(state.position, state.velocity, 300, 1 / 60);
    expect(state.velocity).toBeGreaterThan(0);
    state = stepLiquidSpring(state.position, state.velocity, 20, 5);
    expect(Number.isFinite(state.position)).toBe(true);
    for (let i = 0; i < 120; i++)
      state = stepLiquidSpring(state.position, state.velocity, 20, 1 / 60);
    expect(state.position).toBeCloseTo(20, 3);
    expect(Math.abs(state.velocity)).toBeLessThan(0.01);
  });

  it('selects the nearest tab and clamps to endpoints', () => {
    const centers = [30, 90, 150, 210];
    expect(nearestTab(-500, centers)).toBe(0);
    expect(nearestTab(139, centers)).toBe(2);
    expect(nearestTab(900, centers)).toBe(3);
  });
});

describe('removed mode configuration migration', () => {
  it('drops obsolete fields while preserving lyric preferences on read and write', () => {
    const values = new Map([
      [
        'music-full-config',
        JSON.stringify({
          fontSize: 30,
          centerLyrics: true,
          saltKeepAwake: true,
          saltPlayerTheme: 'dark'
        })
      ]
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) || null,
      setItem: (key: string, value: string) => values.set(key, value)
    });
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    const config = readLyricConfig();
    expect(config.fontSize).toBe(30);
    expect(config.centerLyrics).toBe(true);
    expect(Object.keys(config).some((key) => key.startsWith('salt'))).toBe(false);
    writeLyricConfig(config);
    expect(values.get('music-full-config')).not.toContain('salt');
  });
});
