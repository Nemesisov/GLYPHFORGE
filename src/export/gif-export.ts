/**
 * Animated GIF export. Same GPU render path as the video export (offscreen canvas), but every
 * frame is read back once (export only — the live loop never reads back) and quantised to a
 * 256-colour palette of its own, so colour gradients keep their look as well as GIF allows.
 * Sources: still / animated image (rain, gradient flow, GIF frames), synthetic pattern, video file.
 */
import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import type { RenderSettings } from '../core/settings/types';
import { frameLayout } from '../engine/frame-layout';
import type { GpuBackend, SourceFrame } from '../gpu/types';
import { aiMaskFor } from '../subject/ai-mask';
import { gifDelayMs } from './gif-timing';
import type { ExportSource } from './video-export';

export type GifSource = Exclude<ExportSource, { kind: 'live' }>;

export interface GifExportOptions {
  backend: GpuBackend;
  settings: RenderSettings;
  source: GifSource;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  /** Keep transparency (1-bit, as GIF allows) instead of filling with the background colour. */
  transparent: boolean;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface GifExportResult {
  blob: Blob;
  frames: number;
  bytes: number;
  seconds: number;
}

class GifAborted extends Error {
  constructor() {
    super('aborted');
    this.name = 'AbortError';
  }
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function exportGif(o: GifExportOptions): Promise<GifExportResult> {
  const start = performance.now();
  const canvas = new OffscreenCanvas(o.width, o.height);
  const renderer = o.backend.createRenderer(canvas);
  const readback = new OffscreenCanvas(o.width, o.height);
  const ctx = readback.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    renderer.destroy();
    throw new Error('2d-unavailable');
  }
  const gif = GIFEncoder();
  const delay = gifDelayMs(o.fps);
  const format = o.transparent ? 'rgba4444' : 'rgb565';
  let frames = 0;
  let input: Input | null = null;

  const addFrame = async (source: SourceFrame, timeSec: number, total: number) => {
    if (o.signal?.aborted) throw new GifAborted();
    const { grid, layout } = frameLayout(o.settings, source.width, source.height, o.width, o.height);
    renderer.render({
      source,
      mask: aiMaskFor(source, o.settings),
      settings: o.settings,
      grid,
      layout,
      time: timeSec,
      dt: 1 / o.fps,
    });
    const bitmap = canvas.transferToImageBitmap();
    ctx.clearRect(0, 0, o.width, o.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, o.width, o.height).data;
    const palette = quantize(rgba, 256, o.transparent ? { format, oneBitAlpha: true } : { format });
    const index = applyPalette(rgba, palette, format);
    const transparentIndex = o.transparent ? palette.findIndex((c) => (c[3] ?? 255) === 0) : -1;
    gif.writeFrame(index, o.width, o.height, {
      palette,
      delay,
      repeat: 0,
      ...(transparentIndex >= 0 ? { transparent: true, transparentIndex, dispose: 2 } : {}),
    });
    frames++;
    o.onProgress?.(frames, total);
    await nextTask(); // let the UI repaint the progress bar and handle Cancel
  };

  try {
    if (o.source.kind === 'file') {
      input = new Input({ source: new BlobSource(o.source.file), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('no-video-track');
      const sink = new VideoSampleSink(track);
      const duration = Math.min(o.durationSec, await track.computeDuration());
      const total = Math.max(1, Math.round(duration * o.fps));
      const t0 = await track.getFirstTimestamp();
      const step = 1 / o.fps;
      let nextT = 0;
      for await (const sample of sink.samples(t0, t0 + duration)) {
        const t = sample.timestamp - t0;
        if (t + 1e-6 < nextT) {
          sample.close();
          continue; // the video has more frames than the GIF frame rate asks for
        }
        nextT = Math.max(nextT + step, t + step * 0.5);
        const vf = sample.toVideoFrame();
        try {
          await addFrame(
            { kind: 'videoFrame', frame: vf, width: vf.displayWidth, height: vf.displayHeight },
            t,
            total,
          );
        } finally {
          vf.close();
          sample.close();
        }
      }
    } else {
      const total = Math.max(1, Math.round(o.durationSec * o.fps));
      const source: SourceFrame =
        o.source.kind === 'synthetic'
          ? { kind: 'synthetic', width: o.source.width, height: o.source.height }
          : o.source.frame;
      const frameAt = o.source.kind === 'image' ? o.source.frameAt : undefined;
      for (let i = 0; i < total; i++) await addFrame(frameAt ? frameAt(i / o.fps) : source, i / o.fps, total);
    }
    if (frames === 0) throw new Error('empty-output');
    gif.finish();
  } finally {
    renderer.destroy();
    input?.dispose();
  }

  const bytes = gif.bytes();
  const blob = new Blob([bytes.slice().buffer], { type: 'image/gif' });
  return { blob, frames, bytes: blob.size, seconds: (performance.now() - start) / 1000 };
}
