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

/** Preview: largest integer cell size that fits the view (pixel-crisp glyphs). */
export function previewLayout(
  settings: RenderSettings,
  srcW: number,
  srcH: number,
  viewW: number,
  viewH: number,
): { grid: Grid; layout: ArtLayout } {
  const aspect = cellAspectOf(settings);
  const grid = computeGrid(srcW, srcH, settings.adjust.columns, aspect, settings.characters.mode);
  const fit = fitIntegerCells(grid, aspect, Math.max(1, viewW), Math.max(1, viewH));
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
