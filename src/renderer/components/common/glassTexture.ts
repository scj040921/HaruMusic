// CSS superellipse(1.5) uses the exponent 2^1.5. Icon lenses stay circular.
const powerN = 2 ** 1.5;
export function paintLens(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
  smooth: boolean
) {
  const pixels = ctx.createImageData(w, h);
  const radius = h / 2;
  const bevel = Math.min(16, h * 0.245);
  const words = new Uint32Array(pixels.data.buffer);
  const straightStart = Math.ceil(radius - 0.5);
  const straightEnd = w - straightStart;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(radius, Math.min(w - radius, x + 0.5)) - x - 0.5;
      const dy = radius - y - 0.5;

      // The normal is the gradient of the same superellipse used by the rim.
      const length =
        !smooth || !dx
          ? Math.hypot(dx, dy)
          : (Math.abs(dx) ** powerN + Math.abs(dy) ** powerN) ** (1 / powerN);
      const nx = smooth && dx ? Math.sign(dx) * Math.abs(dx) ** (powerN - 1) : dx;
      const ny = smooth && dx ? Math.sign(dy) * Math.abs(dy) ** (powerN - 1) : dy;
      const distance = radius - length;
      // Smooth return to a flat center. The strongest bend sits just
      // inside the edge, so the label area stays undistorted.
      const t = Math.min(1, Math.max(0, distance / bevel));
      const power =
        (6.75 * t * (1 - t) ** 2) / Math.max(1, smooth && dx ? Math.hypot(nx, ny) : length);
      const p = (w * y + x) * 4;
      pixels.data[p] = 128 + 126 * nx * power;
      pixels.data[p + 1] = 128 + 126 * ny * power;
      pixels.data[p + 3] = 255;
      // The straight portion of a capsule has the same normal across a row.
      // Repeat the computed RGBA bytes without re-evaluating its bevel.
      if (x === straightStart && straightEnd > x + 1) {
        const start = w * y + x;
        words.fill(words[start], start + 1, w * y + straightEnd);
        x = straightEnd - 1;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
