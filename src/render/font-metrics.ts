/**
 * Font metrics measured with a 2D canvas (one-time CPU work per font, never per frame).
 */

export interface FontMetrics {
  /** Advance width of a monospace cell, in em. */
  advance: number;
  /** Ascent / descent of the font box, in em. */
  ascent: number;
  descent: number;
}

/** Line height used for the default cell aspect (terminal-like). */
export const DEFAULT_LINE_HEIGHT = 1.2;

const cache = new Map<string, FontMetrics>();

export function fontCss(family: string, weight: number, sizePx: number): string {
  return `${weight} ${sizePx}px "${family}", ui-monospace, monospace`;
}

export function create2dCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

export function measureFont(family: string, weight: number): FontMetrics {
  const key = `${family}|${weight}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = create2dCanvas(8, 8);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error('2D canvas unavailable');
  const size = 100;
  ctx.font = fontCss(family, weight, size);
  const m = ctx.measureText('M');
  const metrics: FontMetrics = {
    advance: m.width / size || 0.6,
    ascent: (m.fontBoundingBoxAscent || 80) / size,
    descent: (m.fontBoundingBoxDescent || 20) / size,
  };
  cache.set(key, metrics);
  return metrics;
}

/** Cell height / width for a font at the default line height. */
export function autoCellAspect(family: string, weight: number): number {
  const m = measureFont(family, weight);
  return Math.min(3, Math.max(1, DEFAULT_LINE_HEIGHT / m.advance));
}

/** Wait until the font is ready for canvas rasterization. */
export async function ensureFontLoaded(family: string, weight: number): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await document.fonts.load(fontCss(family, weight, 16));
  } catch {
    // Fall back to whatever the browser resolves; rendering still works.
  }
}
