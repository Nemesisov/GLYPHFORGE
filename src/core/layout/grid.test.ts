import { describe, expect, it } from 'vitest';
import { MAX_ROWS, computeGrid, fitIntegerCells, layoutInFrame } from './grid';

describe('computeGrid', () => {
  it('keeps the source proportions with 2:1 cells', () => {
    const g = computeGrid(1920, 1080, 240, 2, 'ramp');
    expect(g.cols).toBe(240);
    expect(g.rows).toBe(68); // 240 * 0.5625 / 2 = 67.5
    expect([g.subX, g.subY]).toEqual([1, 1]);
  });
  it('uses 2×4 sub-samples for braille and 1×2 for half-blocks', () => {
    expect(computeGrid(100, 100, 50, 2, 'braille')).toMatchObject({ subX: 2, subY: 4 });
    expect(computeGrid(100, 100, 50, 2, 'halfBlocks')).toMatchObject({ subX: 1, subY: 2 });
  });
  it('limits the rows for very tall sources by using fewer columns', () => {
    const g = computeGrid(40, 4000, 160, 0, 'ramp');
    expect(g.rows).toBeLessThanOrEqual(MAX_ROWS);
    expect(g.cols).toBe(24);
    expect(g.rows).toBe(1200);
    const extreme = computeGrid(1, 1_000_000, 160, 0, 'ramp');
    expect(extreme.cols).toBe(1);
    expect(extreme.rows).toBe(MAX_ROWS);
  });
  it('clamps the column count', () => {
    expect(computeGrid(100, 100, 1, 2, 'ramp').cols).toBe(8);
    expect(computeGrid(100, 100, 99999, 2, 'ramp').cols).toBe(1200);
  });
});

describe('fitIntegerCells', () => {
  it('finds the largest integer cell that fits the view', () => {
    const g = computeGrid(1920, 1080, 240, 2, 'ramp');
    const fit = fitIntegerCells(g, 2, 1920, 1200);
    expect(fit.cellW).toBe(8);
    expect(fit.cellH).toBe(16);
    expect(fit.outW).toBe(1920);
    expect(fit.outH).toBe(68 * 16);
  });
  it('shrinks the cell when the height does not fit', () => {
    const g = computeGrid(1000, 1000, 100, 2, 'ramp'); // 50 rows
    const fit = fitIntegerCells(g, 2, 1000, 500);
    expect(fit.outW).toBeLessThanOrEqual(1000);
    expect(fit.outH).toBeLessThanOrEqual(500);
    expect(fit.cellW).toBe(5);
  });
});

describe('layoutInFrame', () => {
  it('contain-fits and centers the art in a 4K frame', () => {
    const g = computeGrid(3840, 2160, 240, 2, 'ramp');
    const l = layoutInFrame(g, 2, 3840, 2160);
    expect(l.artW).toBeLessThanOrEqual(3840 + 1e-9);
    expect(l.artH).toBeLessThanOrEqual(2160 + 1e-9);
    expect(l.offsetX).toBeCloseTo((3840 - l.artW) / 2);
    expect(l.cellH / l.cellW).toBeCloseTo(2);
  });
});
