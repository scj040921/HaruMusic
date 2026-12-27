import type { ParticleFrame } from './particleRaster';

type Color = [number, number, number];

// Vote in coarse RGB cells so a single bright pixel can't tint the entire page.
export function coverTones(pixels: Uint8ClampedArray): Color[] {
  const cells = new Map<number, { count: number; sum: Color }>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 160) continue;
    const key = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5);
    let cell = cells.get(key);
    if (!cell) {
      cell = { count: 0, sum: [0, 0, 0] };
      cells.set(key, cell);
    }
    cell.count++;
    for (let j = 0; j < 3; j++) cell.sum[j] += pixels[i + j];
  }
  const colors = Array.from(cells.values(), ({ count, sum }) => {
    const rgb = sum.map((c) => Math.round(c / count)) as Color;
    const peak = Math.max(...rgb);
    const chroma = peak - Math.min(...rgb);
    const score = Math.sqrt(count) * (0.08 + chroma / 150) * (0.4 + peak / 400);
    return { rgb, score };
  });
  if (!colors.length) return [];
  const primary = colors.sort((a, b) => b.score - a.score)[0].rgb;
  const distance = (rgb: Color) =>
    Math.hypot(rgb[0] - primary[0], rgb[1] - primary[1], rgb[2] - primary[2]);
  let accent = primary;
  let best = 0;
  for (const { rgb, score } of colors) {
    const weight = distance(rgb) * score;
    if (weight > best) {
      best = weight;
      accent = rgb;
    }
  }
  return [primary, accent];
}

export const lightSize = 384;

function bloom(rgb: Color, light: boolean) {
  const stamp =
    typeof document === 'undefined'
      ? new OffscreenCanvas(128, 128)
      : document.createElement('canvas');
  stamp.width = stamp.height = 128;
  const ctx = stamp.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  const peak = Math.max(...rgb);
  const color = rgb.map((c) => (light ? c * 0.81 : (c * 235) / Math.max(70, peak) + 20));
  for (const [stop, alpha] of [
    [0, 1],
    [0.18, 0.74],
    [0.48, 0.3],
    [0.78, 0.045],
    [1, 0]
  ]) {
    gradient.addColorStop(stop, 'rgba(' + color.join(',') + ',' + alpha + ')');
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return stamp;
}

// Small cached light brushes, no live blurs or full-screen gradients per frame.
// Two currents share the playback clock, so a seek always lands at the same pose.
export function createCoverLights(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  pixels: Uint8ClampedArray
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const tones = coverTones(pixels);
  let brushes: ReturnType<typeof bloom>[] = [];
  let theme: boolean | undefined;
  return ({ time, light, bass, attack, treble }: ParticleFrame) => {
    if (theme !== light) {
      theme = light;
      brushes = tones.map((rgb) => bloom(rgb, light));
    }
    ctx.clearRect(0, 0, lightSize, lightSize);
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    for (let i = 0; i < brushes.length; i++) {
      const brush = brushes[i];
      const phase = time * (i ? 0.43 : 0.32) + i * Math.PI;
      const pulse = i ? treble * 0.8 + attack * 0.46 : bass * 0.76 + attack * 0.38;
      const x = 192 + 113 * Math.cos(phase);
      const y = 192 + 127 * Math.sin(phase * 1.13);
      const radius = 132 + 46 * pulse;
      ctx.globalAlpha = 0.38 + 0.28 * pulse;
      ctx.drawImage(brush, x - radius, y - radius, 2 * radius, 2 * radius);

      // Layer a soft plume and a narrow crest along the same sweeping arc.
      ctx.save();
      ctx.translate(192, 192);
      ctx.rotate(phase * 0.71 + i * 0.92);
      const drift = Math.sin(phase * 1.7);
      const head = Math.sin(time * 0.73 + i * 2.5) * 110;
      for (let j = -48; j <= 48; j++) {
        const u = j * 4;
        const v = 80 + drift * 30 - u * u * 0.0038 + 18 * Math.sin(u * 0.023 + phase * 3);
        const d = (u - head) / 46;
        const shine = 1 / (1 + d * d);
        const taper = 1 - (j / 48) ** 2;
        const width = 24 + 42 * shine + 24 * pulse;
        ctx.globalAlpha = taper * (0.038 + 0.074 * shine + 0.032 * pulse);
        ctx.drawImage(brush, u - width / 2, v - width / 2, width, width);
        if (shine < 0.11) continue;
        ctx.globalAlpha = taper * shine * (0.54 + 0.36 * pulse);
        const flare = 5 + 5 * pulse;
        ctx.drawImage(brush, u - flare / 2, v - flare / 2, flare, flare);
        const mote = 2 + (2 + 5 * treble) * shine;
        const lift = Math.sin(j * 87.1 + phase * 4) * (12 + 26 * shine);
        ctx.drawImage(brush, u, v + lift, mote, mote);
      }
      ctx.restore();
    }
  };
}
