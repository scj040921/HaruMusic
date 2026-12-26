import { createRaster, type ParticleFrame } from './particleRaster';

const raster = createRaster();
let cover: Uint8ClampedArray;
self.onmessage = ({
  data
}: MessageEvent<{
  pose: ParticleFrame;
  pixels?: Uint8ClampedArray;
  generation: number;
  buffer: ArrayBuffer;
}>) => {
  const { pixels, pose, generation, buffer } = data;
  if (pixels) cover = pixels;
  raster(cover, new Uint8ClampedArray(buffer), pose);
  self.postMessage({ generation, buffer, pose }, { transfer: [buffer] });
};
