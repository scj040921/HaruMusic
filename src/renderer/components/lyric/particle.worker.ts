import { createCoverLights, lightSize } from './coverLights';
import { createRaster, type ParticleFrame } from './particleRaster';

const raster = createRaster();
let cover: Uint8ClampedArray;
let lights: OffscreenCanvas | undefined;
let illuminate: ReturnType<typeof createCoverLights>;
let supported = typeof OffscreenCanvas !== 'undefined';
self.onmessage = ({
  data
}: MessageEvent<{
  pose: ParticleFrame;
  pixels?: Uint8ClampedArray;
  generation: number;
  buffer: ArrayBuffer;
}>) => {
  const { pixels, pose, generation, buffer } = data;
  if (pixels) {
    cover = pixels;
    illuminate = undefined;
  }
  raster(cover, new Uint8ClampedArray(buffer), pose);
  // Keep palette extraction and hundreds of brush draws off the input thread.
  let glow: ImageBitmap | undefined;
  if (supported) {
    try {
      lights ??= new OffscreenCanvas(lightSize, lightSize);
      illuminate ??= createCoverLights(lights, cover);
      if (!illuminate) supported = false;
      else {
        illuminate(pose);
        glow = lights.transferToImageBitmap();
      }
    } catch {
      // Some WebViews expose the interface but cannot transfer a 2D surface.
      supported = false;
      lights = undefined;
      illuminate = undefined;
    }
  }
  self.postMessage(
    { generation, buffer, pose, glow },
    { transfer: glow ? [buffer, glow] : [buffer] }
  );
};
