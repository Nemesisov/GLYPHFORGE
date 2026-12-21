/**
 * Grid geometry: how many rows a source gets for a given column count, how big a cell is in
 * output pixels, and where the art sits inside an output frame. Pure math, unit-tested.
 */
import type { GlyphMode } from '../settings/types';

export interface Grid {
  cols: number;
  rows: number;
  /** Sub-samples per cell horizontally / vertically (braille 2×4, half-blocks 1×2, ramp 1×1). */
  subX: number;
  subY: number;
}

export interface ArtLayout {
  /** Output frame size in pixels. */
  frameW: number;
  frameH: number;
  /** Cell size in output pixels (may be fractional for export frames). */
  cellW: number;
  cellH: number;
  /** Top-left of the art inside the frame. */
  offsetX: number;
  offsetY: number;
  artW: number;
  artH: number;
}

export const MIN_COLUMNS = 8;
export const MAX_COLUMNS = 1200;
/** Very tall sources would otherwise need thousands of rows (millions of cells, huge text). */
export const MAX_ROWS = 1200;

export function subSamples(mode: GlyphMode): { subX: number; subY: number } {
  switch (mode) {
    case 'braille':
      return { subX: 2, subY: 4 };
    case 'halfBlocks':
      return { subX: 1, subY: 2 };
    case 'ramp':
      return { subX: 1, subY: 1 };
  }
}

/**
 * Rows for a source of `srcW × srcH` drawn with `cols` columns of cells whose height is
 * `cellAspect` × their width. Keeps the image's proportions on screen.
 */
export function computeGrid(
  srcW: number,
  srcH: number,
  cols: number,
  cellAspect: number,
  mode: GlyphMode,
): Grid {
  let c = Math.round(Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, cols)));
  const aspect = cellAspect > 0 ? cellAspect : 2;
  const ratio = srcH / Math.max(1, srcW);
  let rows = Math.max(1, Math.round((c * ratio) / aspect));
  if (rows > MAX_ROWS) {
    // Too tall: fewer columns keep the proportions within the row limit.
    c = Math.max(1, Math.floor((MAX_ROWS * aspect) / ratio));
    rows = Math.min(MAX_ROWS, Math.max(1, Math.round((c * ratio) / aspect)));
  }
  return { cols: c, rows, ...subSamples(mode) };
}

/**
 * Largest integer cell size so that the whole grid fits into `viewW × viewH` device pixels.
 * Integer cells keep glyphs pixel-crisp in the live preview. The cell height is
 * `round(cellW × cellAspect)` (at least 1 px).
 */
export function fitIntegerCells(
  grid: Grid,
  cellAspect: number,
  viewW: number,
  viewH: number,
): { cellW: number; cellH: number; outW: number; outH: number } {
  const aspect = cellAspect > 0 ? cellAspect : 2;
  let cellW = Math.max(1, Math.floor(viewW / grid.cols));
  while (cellW > 1 && Math.max(1, Math.round(cellW * aspect)) * grid.rows > viewH) cellW--;
  const cellH = Math.max(1, Math.round(cellW * aspect));
  return { cellW, cellH, outW: cellW * grid.cols, outH: cellH * grid.rows };
}

/** Contain-fit the grid into a fixed output frame (used for exports with a given resolution). */
export function layoutInFrame(grid: Grid, cellAspect: number, frameW: number, frameH: number): ArtLayout {
  const aspect = cellAspect > 0 ? cellAspect : 2;
  const cellW = Math.min(frameW / grid.cols, frameH / (grid.rows * aspect));
  const cellH = cellW * aspect;
  const artW = cellW * grid.cols;
  const artH = cellH * grid.rows;
  return {
    frameW,
    frameH,
    cellW,
    cellH,
    offsetX: (frameW - artW) / 2,
    offsetY: (frameH - artH) / 2,
    artW,
    artH,
  };
}
