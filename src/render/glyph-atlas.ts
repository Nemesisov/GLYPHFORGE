/**
 * Glyph atlas: every glyph of the glyph table rasterized once into a grid of tiles (white glyph,
 * coverage in alpha), uploaded to the GPU as a texture. Block elements and braille patterns are
 * drawn procedurally so they tile seamlessly regardless of the font's own metrics.
 * Ink coverage per glyph is measured here (one-time readback of a 2D canvas, not a GPU readback).
 */
import type { AtlasMetrics } from '../gpu/params';
import { BRAILLE_BASE, brailleDotPosition } from '../core/charsets/braille';
import { create2dCanvas, DEFAULT_LINE_HEIGHT, fontCss, measureFont } from './font-metrics';

export interface GlyphAtlas extends AtlasMetrics {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  /** Ink coverage 0..1 per glyph, same order as the glyph table. */
  coverage: Float32Array;
  key: string;
}

export interface AtlasOptions {
  fontFamily: string;
  fontWeight: number;
  tileW: number;
  tileH: number;
  /** Maximum texture dimension supported by the device. */
  maxSize: number;
}

const PAD = 1;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function atlasKey(glyphKey: string, o: AtlasOptions): string {
  return `${o.fontFamily}|${o.fontWeight}|${o.tileW}x${o.tileH}|${glyphKey}`;
}

export function buildGlyphAtlas(glyphs: readonly string[], glyphKey: string, opts: AtlasOptions): GlyphAtlas {
  const n = Math.max(1, glyphs.length);
  // Clamp the tile size so the atlas fits in a texture.
  let tileW = Math.max(2, Math.round(opts.tileW));
  let tileH = Math.max(2, Math.round(opts.tileH));
  let cols = Math.ceil(Math.sqrt(n));
  let rows = Math.ceil(n / cols);
  while ((tileW + 2 * PAD) * cols > opts.maxSize || (tileH + 2 * PAD) * rows > opts.maxSize) {
    tileW = Math.max(2, Math.floor(tileW * 0.75));
    tileH = Math.max(2, Math.floor(tileH * 0.75));
    cols = Math.ceil(Math.sqrt(n));
    rows = Math.ceil(n / cols);
    if (tileW === 2 && tileH === 2) break;
  }
  const pitchW = tileW + 2 * PAD;
  const pitchH = tileH + 2 * PAD;
  const width = pitchW * cols;
  const height = pitchH * rows;

  const canvas = create2dCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Ctx2D | null;
  if (!ctx) throw new Error('2D canvas unavailable for the glyph atlas');
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';

  const metrics = measureFont(opts.fontFamily, opts.fontWeight);
  const fontSize = Math.max(1, Math.min(tileW / metrics.advance, tileH / DEFAULT_LINE_HEIGHT));
  ctx.font = fontCss(opts.fontFamily, opts.fontWeight, fontSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const baselineOffset = tileH / 2 + ((metrics.ascent - metrics.descent) / 2) * fontSize;

  glyphs.forEach((glyph, i) => {
    const x = (i % cols) * pitchW + PAD;
    const y = Math.floor(i / cols) * pitchH + PAD;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, tileW, tileH);
    ctx.clip();
    if (!drawProcedural(ctx, glyph, x, y, tileW, tileH)) {
      ctx.fillText(glyph, x + tileW / 2, y + baselineOffset);
    }
    ctx.restore();
  });

  const coverage = new Float32Array(glyphs.length);
  const img = ctx.getImageData(0, 0, width, height).data;
  for (let i = 0; i < glyphs.length; i++) {
    const x0 = (i % cols) * pitchW + PAD;
    const y0 = Math.floor(i / cols) * pitchH + PAD;
    let sum = 0;
    for (let y = y0; y < y0 + tileH; y++) {
      for (let x = x0; x < x0 + tileW; x++) sum += img[(y * width + x) * 4 + 3]!;
    }
    coverage[i] = sum / (255 * tileW * tileH);
  }

  return {
    canvas,
    coverage,
    cols,
    tileW,
    tileH,
    pad: PAD,
    width,
    height,
    key: atlasKey(glyphKey, opts),
  };
}

/** Draw block elements and braille procedurally. Returns false for regular glyphs. */
function drawProcedural(ctx: Ctx2D, glyph: string, x: number, y: number, w: number, h: number): boolean {
  if (glyph.length !== 1) return false;
  const cp = glyph.charCodeAt(0);

  // Braille: 2 × 4 round dots.
  if (cp >= BRAILLE_BASE && cp <= BRAILLE_BASE + 0xff) {
    const bits = cp - BRAILLE_BASE;
    const r = Math.max(0.5, Math.min(w / 2, h / 4) * 0.34);
    for (let bit = 0; bit < 8; bit++) {
      if (!(bits & (1 << bit))) continue;
      const { col, row } = brailleDotPosition(bit);
      ctx.beginPath();
      ctx.arc(x + ((col + 0.5) * w) / 2, y + ((row + 0.5) * h) / 4, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return true;
  }

  if (cp < 0x2580 || cp > 0x259f) return false;
  const rect = (fx: number, fy: number, fw: number, fh: number) =>
    ctx.fillRect(x + fx * w, y + fy * h, fw * w, fh * h);
  const shade = (pattern: (px: number, py: number) => boolean) => {
    for (let py = 0; py < h; py++)
      for (let px = 0; px < w; px++) if (pattern(px, py)) ctx.fillRect(x + px, y + py, 1, 1);
  };
  const quad = (tl: boolean, tr: boolean, bl: boolean, br: boolean) => {
    if (tl) rect(0, 0, 0.5, 0.5);
    if (tr) rect(0.5, 0, 0.5, 0.5);
    if (bl) rect(0, 0.5, 0.5, 0.5);
    if (br) rect(0.5, 0.5, 0.5, 0.5);
  };

  if (cp === 0x2580)
    rect(0, 0, 1, 0.5); // ▀
  else if (cp >= 0x2581 && cp <= 0x2588) {
    const f = (cp - 0x2580) / 8; // ▁…█ lower n/8
    rect(0, 1 - f, 1, f);
  } else if (cp >= 0x2589 && cp <= 0x258f) {
    const f = (0x2590 - cp) / 8; // ▉…▏ left n/8
    rect(0, 0, f, 1);
  } else if (cp === 0x2590)
    rect(0.5, 0, 0.5, 1); // ▐
  else if (cp === 0x2591)
    shade((px, py) => (px + 2 * py) % 4 === 0); // ░
  else if (cp === 0x2592)
    shade((px, py) => (px + py) % 2 === 0); // ▒
  else if (cp === 0x2593)
    shade((px, py) => (px + 2 * py) % 4 !== 0); // ▓
  else if (cp === 0x2594)
    rect(0, 0, 1, 1 / 8); // ▔
  else if (cp === 0x2595)
    rect(7 / 8, 0, 1 / 8, 1); // ▕
  else {
    // Quadrants U+2596–U+259F: [tl, tr, bl, br]
    const q: Record<number, [boolean, boolean, boolean, boolean]> = {
      0x2596: [false, false, true, false],
      0x2597: [false, false, false, true],
      0x2598: [true, false, false, false],
      0x2599: [true, false, true, true],
      0x259a: [true, false, false, true],
      0x259b: [true, true, true, false],
      0x259c: [true, true, false, true],
      0x259d: [false, true, false, false],
      0x259e: [false, true, true, false],
      0x259f: [false, true, true, true],
    };
    const v = q[cp];
    if (!v) return false;
    quad(...v);
  }
  return true;
}
