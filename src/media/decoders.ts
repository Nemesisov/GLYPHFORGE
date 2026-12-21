/**
 * Decoders for image formats the browser (WebView2 / Chromium) cannot decode by itself, plus
 * animated GIF / WebP / APNG frames. Libraries are loaded lazily, only when such a file is opened.
 *
 * - SVG: drawn through an <img> into a canvas at a sharp resolution (vector → bitmap).
 * - TIFF: `utif` (MIT). PSD: `ag-psd` (MIT), the flattened composite image.
 * - Animated images: WebCodecs `ImageDecoder`, all frames decoded up front (with a memory limit).
 */

export type ImageFormat = 'native' | 'svg' | 'tiff' | 'psd';

const ext = (name: string) => name.toLowerCase().split('.').pop() ?? '';

export function imageFormat(file: { name: string; type: string }): ImageFormat {
  const e = ext(file.name);
  if (file.type === 'image/svg+xml' || e === 'svg') return 'svg';
  if (file.type === 'image/tiff' || e === 'tif' || e === 'tiff') return 'tiff';
  if (file.type === 'image/vnd.adobe.photoshop' || e === 'psd') return 'psd';
  return 'native';
}

/** Long side used to rasterise SVGs (vector art stays sharp at high column counts). */
export const SVG_RASTER_SIDE = 2048;

async function fromRgba(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Promise<ImageBitmap> {
  // Copy into a fresh ArrayBuffer-backed array (ImageData rejects SharedArrayBuffer views).
  const pixels = new Uint8ClampedArray(width * height * 4);
  pixels.set(data.subarray(0, pixels.length));
  return createImageBitmap(new ImageData(pixels, width, height), { premultiplyAlpha: 'none' });
}

export async function decodeSvg(blob: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // SVGs without width/height report 0 (or 150×150 defaults); use the viewBox ratio when we can.
    let w = img.naturalWidth || 0;
    let h = img.naturalHeight || 0;
    if (!w || !h) {
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(
        await blob.text(),
      );
      w = vb ? Number(vb[1]) : 1;
      h = vb ? Number(vb[2]) : 1;
    }
    const scale = SVG_RASTER_SIDE / Math.max(w, h);
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = new OffscreenCanvas(cw, ch);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.transferToImageBitmap();
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface UtifIfd {
  width: number;
  height: number;
}
interface Utif {
  decode(buffer: ArrayBuffer): UtifIfd[];
  decodeImage(buffer: ArrayBuffer, ifd: UtifIfd): void;
  toRGBA8(ifd: UtifIfd): Uint8Array;
}

export async function decodeTiff(blob: Blob): Promise<ImageBitmap> {
  // utif is CommonJS without types; the shape above covers the three calls we use.
  const mod = (await import('utif')) as unknown as { default?: Utif } & Utif;
  const UTIF: Utif = mod.default ?? mod;
  const buffer = await blob.arrayBuffer();
  const ifds = UTIF.decode(buffer);
  const first = ifds[0];
  if (!first) throw new Error('TIFF without images');
  UTIF.decodeImage(buffer, first);
  const rgba = UTIF.toRGBA8(first);
  return fromRgba(rgba, first.width, first.height);
}

export async function decodePsd(blob: Blob): Promise<ImageBitmap> {
  const { readPsd } = await import('ag-psd');
  const psd = readPsd(await blob.arrayBuffer(), {
    skipLayerImageData: true,
    skipThumbnail: true,
    useImageData: true,
  });
  const img = psd.imageData;
  if (!img) throw new Error('PSD has no flattened image (save with "Maximize compatibility")');
  return fromRgba(img.data as Uint8ClampedArray, img.width, img.height);
}

export interface AnimatedFrames {
  frames: ImageBitmap[];
  /** Display duration of each frame in ms. */
  durations: number[];
}

/** Limits for decoding every frame up front. */
const MAX_FRAMES = 600;
const MAX_TOTAL_PIXELS = 400_000_000; // ≈ 1.6 GB RGBA worst case would be too much; GPU bitmaps are lazy

/**
 * All frames of an animated GIF / WebP / APNG, or null when the image is not animated or
 * `ImageDecoder` is unavailable (the caller then shows the first frame as a still image).
 */
export async function decodeAnimation(blob: Blob): Promise<AnimatedFrames | null> {
  if (typeof ImageDecoder === 'undefined' || !blob.type) return null;
  if (!(await ImageDecoder.isTypeSupported(blob.type).catch(() => false))) return null;
  const decoder = new ImageDecoder({ data: blob.stream(), type: blob.type });
  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    if (!track?.animated) return null;
    await decoder.completed;
    const count = Math.min(track.frameCount, MAX_FRAMES);
    const frames: ImageBitmap[] = [];
    const durations: number[] = [];
    let pixels = 0;
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      pixels += image.displayWidth * image.displayHeight;
      if (pixels > MAX_TOTAL_PIXELS) {
        image.close();
        break;
      }
      // GIF frame durations are in microseconds; browsers treat < 20 ms as 100 ms.
      const ms = (image.duration ?? 100_000) / 1000;
      durations.push(ms < 20 ? 100 : ms);
      frames.push(await createImageBitmap(image, { premultiplyAlpha: 'none' }));
      image.close();
    }
    return frames.length > 1 ? { frames, durations } : (frames.forEach((f) => f.close()), null);
  } finally {
    decoder.close();
  }
}
