/**
 * Turns settings + source size + output target into the grid and art layout a renderer needs.
 */
import { computeGrid, fitIntegerCells, layoutInFrame, type ArtLayout, type Grid } from '../core/layout/grid';
import type { RenderSettings } from '../core/settings/types';
import { autoCellAspect } from '../render/font-metrics';

export function cellAspectOf(settings: RenderSettings): number {
  const c = settings.characters;
  return c.cellAspect > 0 ? c.cellAspect : autoCellAspect(c.fontFamily, c.fontWeight);
}

/** Largest preview canvas side in device pixels (beyond this the canvas is CSS-scaled). */
export const MAX_PREVIEW_SIDE = 8192;

/**
 * Preview layout with integer cell sizes (pixel-crisp glyphs).
 * `cellW` undefined = largest cell size that fits the view ("Fit"); otherwise that cell width in
 * device pixels (zoom), reduced if the canvas would exceed MAX_PREVIEW_SIDE.
 */
export function previewLayout(
  settings: RenderSettings,
  srcW: number,
  srcH: number,
  viewW: number,
  viewH: number,
  cellW?: number,
): { grid: Grid; layout: ArtLayout } {
  const aspect = cellAspectOf(settings);
  const grid = computeGrid(srcW, srcH, settings.adjust.columns, aspect, settings.characters.mode);
  let fit = fitIntegerCells(grid, aspect, Math.max(1, viewW), Math.max(1, viewH));
  if (cellW !== undefined) {
    const maxW = Math.max(1, Math.floor(MAX_PREVIEW_SIDE / grid.cols));
    const maxH = Math.max(1, Math.floor(MAX_PREVIEW_SIDE / grid.rows));
    let cw = Math.max(1, Math.min(maxW, Math.round(cellW)));
    while (cw > 1 && Math.max(1, Math.round(cw * aspect)) > maxH) cw--;
    const ch = Math.max(1, Math.round(cw * aspect));
    fit = { cellW: cw, cellH: ch, outW: cw * grid.cols, outH: ch * grid.rows };
  }
  return {
    grid,
    layout: {
      frameW: fit.outW,
      frameH: fit.outH,
      cellW: fit.cellW,
      cellH: fit.cellH,
      offsetX: 0,
      offsetY: 0,
      artW: fit.outW,
      artH: fit.outH,
    },
  };
}

/** Export / benchmark: contain-fit into a fixed frame (fractional cells allowed). */
export function frameLayout(
  settings: RenderSettings,
  srcW: number,
  srcH: number,
  frameW: number,
  frameH: number,
): { grid: Grid; layout: ArtLayout } {
  const aspect = cellAspectOf(settings);
  const grid = computeGrid(srcW, srcH, settings.adjust.columns, aspect, settings.characters.mode);
  return { grid, layout: layoutInFrame(grid, aspect, frameW, frameH) };
}
