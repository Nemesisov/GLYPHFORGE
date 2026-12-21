import { describe, expect, it } from 'vitest';
import type { CellSnapshot } from './plain';
import { cellsToAnsi, cellsToHtml, cellsToSvg, richCellAt } from './rich';

const f = new Float32Array(1);
const u = new Uint32Array(f.buffer);
const bits = (v: number) => {
  f[0] = v;
  return u[0]!;
};
const rgba = (r: number, g: number, b: number, a: number) => (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;

/** 3 × 1 grid: red "A", red "B" (half brightness), empty. */
function snap(): CellSnapshot {
  const data = new Uint32Array([
    1,
    rgba(255, 0, 0, 255),
    0,
    bits(1),
    2,
    rgba(255, 0, 0, 255),
    0,
    bits(0.5),
    0,
    0,
    0,
    bits(0),
  ]);
  return { cols: 3, rows: 1, data, glyphs: [' ', 'A', '<'] };
}
const opts = { background: '#000000', transparent: false };

describe('rich text export', () => {
  it('applies brightness to the foreground', () => {
    expect(richCellAt(snap(), 1, 0, opts).fg).toEqual([128, 0, 0]);
    expect(richCellAt(snap(), 0, 0, opts).fg).toEqual([255, 0, 0]);
  });
  it('escapes HTML and merges runs', () => {
    const html = cellsToHtml(snap(), opts);
    expect(html).toContain('&lt;');
    expect(html).toContain('color:#ff0000');
    expect(html).toContain('background:#000000');
  });
  it('omits the page background when transparent', () => {
    expect(cellsToHtml(snap(), { ...opts, transparent: true })).not.toContain('background:#000000');
    expect(cellsToSvg(snap(), { ...opts, transparent: true })).not.toContain('<rect');
  });
  it('writes truecolor ANSI and resets each line', () => {
    const a = cellsToAnsi(snap(), opts);
    expect(a).toContain('\x1b[38;2;255;0;0mA');
    expect(a).toContain('\x1b[0m');
  });
  it('writes SVG text with escaped characters', () => {
    const s = cellsToSvg(snap(), opts);
    expect(s).toContain('<svg');
    expect(s).toContain('&lt;');
  });
});
