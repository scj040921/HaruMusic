export type ParticleFrame = {
  time: number;
  light: boolean;
  bass: number;
  attack: number;
  treble: number;
};

// Keep cost independent of WebView DPR. Each sample owns a small soft dot
// in one reusable raster, with extra space for bass excursions at the edges.
export const grid = 128;
const pitch = 5;
export const size = grid * pitch + 128;
const center = size / 2;
export function createRaster() {
  const dots = Array.from({ length: grid * grid }, (_, i) => {
    const x = ((i % grid) + 0.5 - grid / 2) * pitch;
    const y = (Math.floor(i / grid) + 0.5 - grid / 2) * pitch;
    const seed = Math.sin(i * 78.233 + 1.21) * 43758.545;
    const depth = seed - Math.floor(seed);
    const distance = Math.hypot(x, y);
    return {
      x,
      y,
      depth,
      cos: Math.cos(depth * 6.28),
      sin: Math.sin(depth * 6.28),
      ringSin: Math.sin(distance * 0.043),
      ringCos: Math.cos(distance * 0.043),
      edge: Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - 252) / 68)
    };
  });
  const brushes = [1.65, 2.1, 2.5, 3].map((radius) => {
    const stamp: { offset: number; alpha: number }[] = [];
    for (let y = -3; y <= 3; y++)
      for (let x = -3; x <= 3; x++) {
        const a = Math.min(1, Math.max(0, radius - Math.hypot(x, y)));
        if (a) stamp.push({ offset: 4 * (x + y * size), alpha: a });
      }
    return stamp;
  });
  return function raster(
    pixels: Uint8ClampedArray,
    out: Uint8ClampedArray,
    { time, light, bass, treble, attack }: ParticleFrame
  ) {
    // Rotate precomputed unit vectors instead of doing three trig calls per point.
    const cx = Math.cos(time * 0.65),
      sx = Math.sin(time * 0.65);
    const cy = Math.cos(time * 0.74),
      sy = Math.sin(time * 0.74);
    const cw = Math.cos(time * 2.3),
      sw = Math.sin(time * 2.3);
    const beat = 0.06 * bass + 0.056 * attack;

    out.fill(0);
    for (let i = 0; i < dots.length; i++) {
      const { x, y, depth, cos, sin, ringSin, ringCos, edge } = dots[i];
      const k = i * 4;
      const r = pixels[k],
        g = pixels[k + 1],
        b = pixels[k + 2];
      const luma = (0.26 * r + 0.63 * g + 0.11 * b) / 255;
      const wave = ringSin * cw - ringCos * sw;
      const crest = Math.max(0, wave * 5 - 4) * (0.24 + attack * 0.76);
      const expansion =
        1 + beat * (0.4 + 0.6 * depth) + wave * (0.008 + 0.018 * attack) + 0.012 * (luma - 0.5);
      const scatter = (1.4 + edge * edge * 14 + treble * 8) * (depth + 0.24);
      const px = Math.round(center + x * expansion + (cos * cx - sin * sx) * scatter);
      const py = Math.round(center + y * expansion + (sin * cy + cos * sy) * scatter);
      if (px < 3 || py < 3 || px >= size - 3 || py >= size - 3) continue;
      const base = 4 * (py * size + px);
      const energy = light ? 1 - luma : luma;
      const intensity =
        (0.53 + 0.42 * energy + 0.18 * attack + crest * 0.42) *
        (1 - 0.84 * edge * edge) *
        pixels[k + 3];
      const gain = light ? 1 - 0.38 * crest : 1 + 0.72 * crest;
      const brush = brushes[Math.min(3, Math.floor(0.48 + energy * 2 + depth + 0.7 * treble))];
      const red = r * gain,
        green = g * gain,
        blue = b * gain;
      for (let j = 0; j < brush.length; j++) {
        const { offset, alpha } = brush[j];
        const p = base + offset;
        const opacity = alpha * intensity;
        if (out[p + 3] >= opacity) continue;
        out[p] = red;
        out[p + 1] = green;
        out[p + 2] = blue;
        out[p + 3] = opacity;
      }
    }
  };
}
