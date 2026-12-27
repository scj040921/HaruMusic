import { paintLens } from './glassTexture';

self.onmessage = async ({ data }: MessageEvent<{ w: number; h: number; smooth: boolean }>) => {
  try {
    const { w, h, smooth } = data;
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Offscreen 2D unavailable');
    paintLens(ctx, w, h, smooth);
    self.postMessage(await canvas.convertToBlob());
  } catch {
    self.postMessage(null);
  }
};
