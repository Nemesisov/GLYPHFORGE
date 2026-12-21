/**
 * Still image export: renders one frame with a fresh GPU renderer into an offscreen canvas at the
 * requested size and encodes it as PNG (alpha kept for a transparent background).
 */
import type { RenderSettings } from '../core/settings/types';
import { cellAspectOf, frameLayout } from '../engine/frame-layout';
import { computeGrid } from '../core/layout/grid';
import type { GpuBackend, SourceFrame } from '../gpu/types';
import { aiMaskFor } from '../subject/ai-mask';

/** Largest PNG side (GPU texture limit on most hardware). */
export const MAX_IMAGE_SIDE = 8192;

/** Output size with the art's exact proportions and the given long side. */
export function imageSize(
  settings: RenderSettings,
  srcW: number,
  srcH: number,
  longSide: number,
): { width: number; height: number } {
  const aspect = cellAspectOf(settings);
  const grid = computeGrid(srcW, srcH, settings.adjust.columns, aspect, settings.characters.mode);
  const artRatio = grid.cols / (grid.rows * aspect); // width / height of the art
  const side = Math.min(MAX_IMAGE_SIDE, Math.max(16, Math.round(longSide)));
  return artRatio >= 1
    ? { width: side, height: Math.max(1, Math.round(side / artRatio)) }
    : { width: Math.max(1, Math.round(side * artRatio)), height: side };
}

export interface ImageExportOptions {
  backend: GpuBackend;
  settings: RenderSettings;
  frame: SourceFrame;
  width: number;
  height: number;
  /** Animation time of the frame (gradient flow, rain). */
  time: number;
}

/** Seconds of rain simulated before the still is taken, so the streams are already falling. */
const RAIN_WARMUP_SEC = 3;
const WARMUP_FPS = 30;

export async function exportPng(o: ImageExportOptions): Promise<Blob> {
  const canvas = new OffscreenCanvas(o.width, o.height);
  const renderer = o.backend.createRenderer(canvas);
  try {
    const { grid, layout } = frameLayout(o.settings, o.frame.width, o.frame.height, o.width, o.height);
    const input = {
      source: o.frame,
      mask: aiMaskFor(o.frame, o.settings),
      settings: o.settings,
      grid,
      layout,
    };
    if (o.settings.rain.enabled) {
      const steps = RAIN_WARMUP_SEC * WARMUP_FPS;
      for (let i = steps; i > 0; i--) {
        renderer.render({ ...input, time: o.time - i / WARMUP_FPS, dt: 1 / WARMUP_FPS });
      }
    }
    renderer.render({ ...input, time: o.time, dt: o.settings.rain.enabled ? 1 / WARMUP_FPS : 0 });
    // transferToImageBitmap works for WebGPU and WebGL2 offscreen canvases (GPU → bitmap).
    const bitmap = canvas.transferToImageBitmap();
    const out = new OffscreenCanvas(o.width, o.height);
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('2d-unavailable');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return await out.convertToBlob({ type: 'image/png' });
  } finally {
    renderer.destroy();
  }
}
