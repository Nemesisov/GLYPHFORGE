import { describe, expect, it } from 'vitest';
import { CELL_U32, cellsToLines, cellsToText, type CellSnapshot } from './plain';

function snapshot(cols: number, rows: number, indices: number[], glyphs: string[]): CellSnapshot {
  const data = new Uint32Array(cols * rows * CELL_U32);
  indices.forEach((g, i) => {
    data[i * CELL_U32] = g | (1 << 16); // flags in the high bits must be ignored
  });
  return { cols, rows, data, glyphs };
}

describe('plain text export', () => {
  it('turns glyph indices into rows of text', () => {
    const s = snapshot(3, 2, [0, 1, 2, 2, 1, 0], [' ', '+', '@']);
    expect(cellsToLines(s)).toEqual([' +@', '@+ ']);
    expect(cellsToText(s)).toBe(' +@\n@+ ');
    expect(cellsToText(s, '\r\n')).toBe(' +@\r\n@+ ');
  });
  it('maps unknown glyph indices to spaces', () => {
    const s = snapshot(2, 1, [0, 99], ['#']);
    expect(cellsToText(s)).toBe('# ');
  });
});
