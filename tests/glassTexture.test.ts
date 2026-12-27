import { describe, expect, it } from 'vitest';

import { paintLens } from '../src/renderer/components/common/glassTexture';

function texture(w: number, h: number, smooth: boolean) {
  const data = new Uint8ClampedArray(w * h * 4);
  const ctx = {
    createImageData: () => ({ data }),
    putImageData() {}
  } as unknown as CanvasRenderingContext2D;
  paintLens(ctx, w, h, smooth);
  return (x: number, y: number) => Array.from(data.subarray((w * y + x) * 4, (w * y + x + 1) * 4));
}

describe('glass refraction', () => {
  it.each([320, 375, 520])('keeps the label area flat and the bevel symmetric at %i px', (w) => {
    const sample = texture(w, 56, true);
    expect(sample(w >> 1, 28)).toEqual([128, 128, 0, 255]);
    expect(sample(28, 4)).toEqual(sample(w - 29, 4));
    expect(sample(28, 4)[1]).toBeGreaterThan(240);
    expect(sample(4, 27)[0]).toBeGreaterThan(240);
    expect(sample(w - 5, 27)[0]).toBeLessThan(16);
    expect(sample(26, 4)[0]).toBeCloseTo(128, -1);
  });

  it('follows the wider continuous corners without deforming a circular icon', () => {
    const wide = texture(320, 44, true);
    const icon = texture(44, 44, false);
    expect(icon(5, 5)).toEqual([128, 128, 0, 255]);
    expect(wide(5, 5)[0]).toBeGreaterThan(128);
    expect(wide(5, 5)[0]).toBe(wide(5, 5)[1]);
    expect(icon(21, 21)).toEqual([128, 128, 0, 255]);
  });
});
