/**
 * Built-in character sets. Ramps are ordered dark → bright (index 0 = least ink).
 * The density auto-sort (Milestone 4) re-orders them by measured ink coverage in the
 * active font; this order is the hand-tuned default.
 */

export type CharsetId =
  | 'standard'
  | 'detailed'
  | 'simple'
  | 'letters'
  | 'numbers'
  | 'symbols'
  | 'binary'
  | 'hex'
  | 'blocks'
  | 'halfBlocks'
  | 'braille'
  | 'box'
  | 'katakana'
  | 'dots'
  | 'slashes'
  | 'squares'
  /** The user's own ramp (`characters.customChars`). */
  | 'custom';

/** Charsets that are not a luminance ramp but a sub-cell encoding handled by a special glyph mode. */
export type SpecialCharset = 'halfBlocks' | 'braille';

export const CHARSET_RAMPS: Record<Exclude<CharsetId, SpecialCharset | 'custom'>, string> = {
  standard: ' .,:;+*?%S#@',
  // Paul Bourke's 70-level ramp, reversed to dark → bright.
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  simple: ' .:-=+*#%@',
  letters: ' ilrtcjvfxnuzoesyaJkhdbpqgTYLFXZUCVmwOQSAKEHGDRNBWM',
  numbers: ' 1742359680',
  symbols: ' .\'`-_:,;^~"!*+=/\\|()<>[]{}?%&$#@',
  binary: ' 10',
  hex: ' 17ACF4E2359D06B8',
  blocks: ' ░▒▓█',
  box: ' ╴╵─│┐┌└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬',
  // Half-width katakana + digits + a few symbols: the classic "digital rain" glyph set.
  katakana: 'ｦｱｳｴｵｶｷｹｺｻｼｽｾｿﾀﾂﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ012345789Z:."=*+-<>¦',
  dots: ' .·•●',
  slashes: ' .,-_~=/\\|',
  // Extra (PLAN E1): square "pixels" for the white-square look of reference 3.
  squares: ' ·▫▪◾■█',
};

/** Glyphs used by the matrix rain by default. */
export const RAIN_DEFAULT_CHARS = CHARSET_RAMPS.katakana;

/** Half-block glyphs: index = (top ? 1 : 0) | (bottom ? 2 : 0). */
export const HALF_BLOCK_GLYPHS = [' ', '▀', '▄', '█'] as const;

/**
 * Split a string into user-perceived characters (grapheme clusters), so custom charsets with
 * combining marks or emoji sequences stay intact.
 */
export function splitGlyphs(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/** Remove duplicate glyphs while keeping the first occurrence order. */
export function uniqueGlyphs(glyphs: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of glyphs) {
    if (!seen.has(g)) {
      seen.add(g);
      out.push(g);
    }
  }
  return out;
}
