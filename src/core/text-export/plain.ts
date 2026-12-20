/**
 * Plain-text export from a cell buffer readback.
 * Cell layout (GPU): 4 × u32 per cell — x: glyph index (low 16 bits) | flags (high 16 bits),
 * y: packed fg rgba8, z: packed bg rgba8, w: f32 brightness bits.
 */
export const CELL_U32 = 4;

export interface CellSnapshot {
  cols: number;
  rows: number;
  /** cols × rows × CELL_U32 */
  data: Uint32Array;
  /** Glyph table at the time of the readback. */
  glyphs: readonly string[];
}

export function glyphIndexAt(snapshot: CellSnapshot, col: number, row: number): number {
  return snapshot.data[(row * snapshot.cols + col) * CELL_U32]! & 0xffff;
}

/** One string per row. Unknown indices become spaces. */
export function cellsToLines(snapshot: CellSnapshot): string[] {
  const lines: string[] = [];
  for (let r = 0; r < snapshot.rows; r++) {
    let line = '';
    for (let c = 0; c < snapshot.cols; c++) {
      line += snapshot.glyphs[glyphIndexAt(snapshot, c, r)] ?? ' ';
    }
    lines.push(line);
  }
  return lines;
}

export function cellsToText(snapshot: CellSnapshot, lineEnding: '\n' | '\r\n' = '\n'): string {
  return cellsToLines(snapshot).join(lineEnding);
}
