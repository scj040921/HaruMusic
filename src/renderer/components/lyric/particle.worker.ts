import { createCoverLights } from './coverLights';
import { createRaster, type ParticleFrame, size } from './particleRaster';

const raster = createRaster();
let cover: Uint8ClampedArray;
let ctx: OffscreenCanvasRenderingContext2D;
let frame: ImageData;
let lights: OffscreenCanvas;
let illuminate: ReturnType<typeof createCoverLights>;

self.onmessage = ({
  data
}: MessageEvent<{
  pose: ParticleFrame;
  pixels?: Uint8ClampedArray;
  generation: number;
  surface?: OffscreenCanvas;
  glow?: OffscreenCanvas;
}>) => {
  const { pixels, pose, generation, surface, glow } = data;
  if (surface && glow) {
    const target = surface.getContext('2d');
    if (!target) throw new Error('No offscreen raster context');
    ctx = target;
    frame = ctx.createImageData(size, size);
    lights = glow;
  }
  if (pixels) {
    cover = pixels;
    illuminate = createCoverLights(lights, cover);
    if (!illuminate) throw new Error('No offscreen light context');
  }
  const start = performance.now();
  raster(cover, frame.data, pose);
  ctx.putImageData(frame, 0, 0);
  illuminate?.(pose);
  // Both surfaces are presented by the compositor. Only acknowledge completion.
  self.postMessage({ generation, elapsed: performance.now() - start });
};
