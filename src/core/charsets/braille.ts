/**
 * Braille patterns (U+2800–U+28FF) encode a 2×4 dot matrix per character.
 * Unicode dot numbering → bit:
 *   col 0: dot1 (row0) bit0, dot2 (row1) bit1, dot3 (row2) bit2, dot7 (row3) bit6
 *   col 1: dot4 (row0) bit3, dot5 (row1) bit4, dot6 (row2) bit5, dot8 (row3) bit7
 * The same table is used in the cell shaders (keep in sync).
 */
export const BRAILLE_BASE = 0x2800;

/** BRAILLE_BIT[row][col] → bit index. */
export const BRAILLE_BIT: readonly (readonly [number, number])[] = [
  [0, 3],
  [1, 4],
  [2, 5],
  [6, 7],
];

/** Bitmask for a set of lit sub-pixels given as a 4-row × 2-col boolean grid. */
export function brailleBits(lit: (row: number, col: number) => boolean): number {
  let bits = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      if (lit(row, col)) bits |= 1 << BRAILLE_BIT[row]![col]!;
    }
  }
  return bits;
}

export function brailleChar(bits: number): string {
  return String.fromCharCode(BRAILLE_BASE + (bits & 0xff));
}

/** All 256 braille glyphs in bit order (index = bitmask). */
export function allBrailleGlyphs(): string[] {
  return Array.from({ length: 256 }, (_, i) => brailleChar(i));
}

/** Position (col, row) of each of the 8 dots, indexed by bit. */
export function brailleDotPosition(bit: number): { col: number; row: number } {
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      if (BRAILLE_BIT[row]![col] === bit) return { col, row };
    }
  }
  throw new RangeError(`Invalid braille bit ${bit}`);
}
