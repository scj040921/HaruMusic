import { describe, expect, it } from 'vitest';

import { coverTones } from '../src/renderer/components/lyric/coverLights';
import { createRaster, grid, size } from '../src/renderer/components/lyric/particleRaster';

describe('cover lighting', () => {
  it('keeps the dominant and accent hues and ignores transparent pixels', () => {
    const blue = [18, 49, 211, 255];
    const gold = [251, 182, 76, 255];
    const pixels = new Uint8ClampedArray([...blue, ...blue, ...blue, ...gold, 255, 0, 0, 0]);
    expect(coverTones(pixels)).toEqual([blue.slice(0, 3), gold.slice(0, 3)]);
    expect(coverTones(new Uint8ClampedArray(4))).toEqual([]);
  });
  it('does not add color to grayscale art', () => {
    const tones = coverTones(new Uint8ClampedArray([0, 0, 0, 255, 202, 202, 202, 255]));
    for (const [r, g, b] of tones) expect([g, b]).toEqual([r, r]);
  });
  it('responds to a transient without drifting when paused or seeking back', () => {
    const raster = createRaster();
    const pixels = new Uint8ClampedArray(grid * grid * 4).fill(185);
    const buffer = new Uint8ClampedArray(size * size * 4);
    const pose = { time: 8, light: false, bass: 0, treble: 0, attack: 0 };
    raster(pixels, buffer, pose);
    const still = buffer.slice();
    raster(pixels, buffer, { ...pose, attack: 1 });
    expect(buffer.some((value, i) => value !== still[i])).toBe(true);
    raster(pixels, buffer, pose);
    expect(buffer.every((value, i) => value === still[i])).toBe(true);
  });
});
