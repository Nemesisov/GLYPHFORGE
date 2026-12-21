/**
 * Coloured text exports (HTML, ANSI, SVG) from a cell buffer readback. Colours match the preview:
 * glyph colour = cell foreground × cell brightness, drawn over the cell background (alpha-blended)
 * over the global background.
 */
import { hexToRgb } from '../color/hex';
import { CELL_U32, type CellSnapshot } from './plain';

export interface RichOptions {
  /** Global background `#rrggbb`. */
  background: string;
  /** No background fill at all (HTML/SVG transparent, ANSI default terminal background). */
  transparent: boolean;
}

type Bytes = [number, number, number];

interface RichCell {
  ch: string;
  fg: Bytes;
  /** null = nothing drawn behind the glyph. */
  bg: Bytes | null;
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

function brightnessOf(bits: number): number {
  u32[0] = bits;
  return f32[0]!;
}

const clampByte = (v: number) => Math.min(255, Math.max(0, Math.round(v)));

export function richCellAt(snap: CellSnapshot, col: number, row: number, opts: RichOptions): RichCell {
  const i = (row * snap.cols + col) * CELL_U32;
  const x = snap.data[i]!;
  const fgPacked = snap.data[i + 1]!;
  const bgPacked = snap.data[i + 2]!;
  const bright = brightnessOf(snap.data[i + 3]!);
  const ch = snap.glyphs[x & 0xffff] ?? ' ';
  const fg: Bytes = [
    clampByte((fgPacked & 255) * bright),
    clampByte(((fgPacked >>> 8) & 255) * bright),
    clampByte(((fgPacked >>> 16) & 255) * bright),
  ];
  const bgA = (bgPacked >>> 24) / 255;
  let bg: Bytes | null = null;
  if (bgA > 0) {
    const base = opts.transparent ? [0, 0, 0] : hexToRgb(opts.background).map((v) => v * 255);
    const cell = [bgPacked & 255, (bgPacked >>> 8) & 255, (bgPacked >>> 16) & 255];
    bg = [0, 1, 2].map((k) => clampByte(base[k]! * (1 - bgA) + cell[k]! * bgA)) as Bytes;
  }
  return { ch, fg, bg };
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');
const toHex = (c: Bytes) => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
const same = (a: Bytes | null, b: Bytes | null) =>
  a === b || (a !== null && b !== null && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

interface Run {
  text: string;
  fg: Bytes;
  bg: Bytes | null;
}

/** Row → runs of equal colour (spaces take the colour of the run they sit in, so runs stay long). */
function rowRuns(snap: CellSnapshot, row: number, opts: RichOptions): Run[] {
  const runs: Run[] = [];
  for (let c = 0; c < snap.cols; c++) {
    const cell = richCellAt(snap, c, row, opts);
    const last = runs[runs.length - 1];
    const blank = cell.ch === ' ';
    if (last && same(last.bg, cell.bg) && (blank || same(last.fg, cell.fg))) {
      last.text += cell.ch;
    } else if (last && blank && !cell.bg && !last.bg) {
      last.text += cell.ch;
    } else {
      runs.push({ text: cell.ch, fg: cell.fg, bg: cell.bg });
    }
  }
  return runs;
}

export function cellsToHtml(snap: CellSnapshot, opts: RichOptions): string {
  const bg = opts.transparent ? '' : `background:${opts.background};`;
  const rows: string[] = [];
  for (let r = 0; r < snap.rows; r++) {
    rows.push(
      rowRuns(snap, r, opts)
        .map((run) => {
          const style = `color:${toHex(run.fg)}${run.bg ? `;background:${toHex(run.bg)}` : ''}`;
          return `<span style="${style}">${escapeXml(run.text)}</span>`;
        })
        .join(''),
    );
  }
  return [
    '<!DOCTYPE html>',
    '<meta charset="utf-8">',
    '<title>GLYPHFORGE</title>',
    `<pre style="${bg}margin:0;padding:1em;display:inline-block;font-family:'JetBrains Mono',Consolas,'Courier New',monospace;font-size:10px;line-height:1.2;letter-spacing:0">${rows.join('\n')}</pre>`,
    '',
  ].join('\n');
}

export function cellsToAnsi(snap: CellSnapshot, opts: RichOptions, lineEnding: '\n' | '\r\n' = '\n'): string {
  const lines: string[] = [];
  for (let r = 0; r < snap.rows; r++) {
    let line = '';
    for (const run of rowRuns(snap, r, opts)) {
      const bg = run.bg ? `\x1b[48;2;${run.bg[0]};${run.bg[1]};${run.bg[2]}m` : '\x1b[49m';
      line += `${bg}\x1b[38;2;${run.fg[0]};${run.fg[1]};${run.fg[2]}m${run.text}`;
    }
    lines.push(`${line}\x1b[0m`);
  }
  return lines.join(lineEnding) + lineEnding;
}

/** Vector text: one `<text>` per row; each character is pinned to its cell so spacing is exact. */
export function cellsToSvg(snap: CellSnapshot, opts: RichOptions, cellAspect = 2): string {
  const fontSize = 10;
  const cw = fontSize * 0.6;
  const ch = cw * cellAspect;
  const w = +(snap.cols * cw).toFixed(2);
  const h = +(snap.rows * ch).toFixed(2);
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  ];
  if (!opts.transparent) out.push(`<rect width="100%" height="100%" fill="${escapeXml(opts.background)}"/>`);
  out.push(
    `<g font-family="'JetBrains Mono',Consolas,'Courier New',monospace" font-size="${fontSize}" xml:space="preserve">`,
  );
  for (let r = 0; r < snap.rows; r++) {
    let x = 0;
    const y = +(r * ch + ch * 0.75).toFixed(2);
    for (const run of rowRuns(snap, r, opts)) {
      const n = run.text.length;
      if (run.bg) {
        out.push(
          `<rect x="${+(x * cw).toFixed(2)}" y="${+(r * ch).toFixed(2)}" width="${+(n * cw).toFixed(2)}" height="${+ch.toFixed(2)}" fill="${toHex(run.bg)}"/>`,
        );
      }
      if (run.text.trim() !== '') {
        out.push(
          `<text x="${+(x * cw).toFixed(2)}" y="${y}" fill="${toHex(run.fg)}" textLength="${+(n * cw).toFixed(2)}" lengthAdjust="spacing">${escapeXml(run.text)}</text>`,
        );
      }
      x += n;
    }
  }
  out.push('</g>', '</svg>', '');
  return out.join('\n');
}
