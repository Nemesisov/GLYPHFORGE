import { describe, expect, it } from 'vitest';
import { BRAILLE_BASE, brailleBits, brailleChar, brailleDotPosition } from './braille';
import { buildGlyphTable, rampGlyphs } from './glyph-table';
import { CHARSET_RAMPS, splitGlyphs, uniqueGlyphs } from './presets';
import { defaultSettings } from '../settings/defaults';

describe('charset presets', () => {
  it('has a 70-glyph detailed ramp and a 10-glyph simple ramp', () => {
    expect(splitGlyphs(CHARSET_RAMPS.detailed)).toHaveLength(70);
    expect(splitGlyphs(CHARSET_RAMPS.simple)).toHaveLength(10);
  });
  it('starts every ramp (except the rain set) with a blank', () => {
    for (const [id, ramp] of Object.entries(CHARSET_RAMPS)) {
      if (id === 'katakana') continue;
      expect(ramp[0], id).toBe(' ');
    }
  });
  it('splits grapheme clusters (emoji, combining marks) as single glyphs', () => {
    expect(splitGlyphs('a👍🏽é')).toEqual(['a', '👍🏽', 'é']);
  });
  it('removes duplicates keeping order', () => {
    expect(uniqueGlyphs(['a', 'b', 'a', 'c', 'b'])).toEqual(['a', 'b', 'c']);
  });
  it('uses custom characters only for the custom charset', () => {
    expect(rampGlyphs('custom', ' xX')).toEqual([' ', 'x', 'X']);
    expect(rampGlyphs('custom', 'aab')).toEqual(['a', 'b']);
    expect(rampGlyphs('custom', ' .' + String.fromCharCode(10) + 'o' + String.fromCharCode(9) + 'O')).toEqual(
      [' ', '.', 'o', 'O'],
    );
    expect(rampGlyphs('standard', ' xX')).toEqual(splitGlyphs(CHARSET_RAMPS.standard));
  });
  it('falls back to the standard ramp when the custom ramp is too short', () => {
    expect(rampGlyphs('custom', '')).toEqual(splitGlyphs(CHARSET_RAMPS.standard));
    expect(rampGlyphs('custom', 'xxx')).toEqual(splitGlyphs(CHARSET_RAMPS.standard));
  });
});

describe('braille', () => {
  it('maps the Unicode dot numbering to bits', () => {
    expect(brailleBits((r, c) => r === 0 && c === 0)).toBe(1); // dot 1
    expect(brailleBits((r, c) => r === 3 && c === 1)).toBe(128); // dot 8
    expect(brailleBits(() => true)).toBe(255);
    expect(brailleChar(255)).toBe('⣿');
    expect(brailleChar(0).charCodeAt(0)).toBe(BRAILLE_BASE);
  });
  it('locates dots by bit', () => {
    expect(brailleDotPosition(6)).toEqual({ col: 0, row: 3 });
    expect(brailleDotPosition(3)).toEqual({ col: 1, row: 0 });
  });
});

describe('buildGlyphTable', () => {
  it('lays out ramp, rain, braille and half-block ranges', () => {
    const s = defaultSettings();
    s.rain.enabled = true;
    s.characters.mode = 'braille';
    const t = buildGlyphTable(s);
    expect(t.rampStart).toBe(0);
    expect(t.rampCount).toBe(splitGlyphs(CHARSET_RAMPS.standard).length);
    expect(t.rainStart).toBe(t.rampCount);
    expect(t.rainCount).toBeGreaterThan(10);
    expect(t.brailleStart).toBe(t.rainStart + t.rainCount);
    expect(t.glyphs[t.brailleStart + 255]).toBe('⣿');
    expect(t.halfStart).toBe(-1);
  });
  it('omits optional ranges when unused', () => {
    const t = buildGlyphTable(defaultSettings());
    expect(t.rainCount).toBe(0);
    expect(t.brailleStart).toBe(-1);
    expect(t.glyphs).toHaveLength(t.rampCount);
  });
});

describe('blank glyph', () => {
  it('reuses the ramp space or adds one', () => {
    const d = defaultSettings();
    const t = buildGlyphTable(d);
    expect(t.glyphs[t.blankIndex]).toBe(' ');
    expect(t.blankIndex).toBe(t.rampStart); // standard ramp starts with a space
    const c = defaultSettings();
    c.characters.charset = 'custom';
    c.characters.customChars = 'xX';
    const u = buildGlyphTable(c);
    expect(u.glyphs[u.blankIndex]).toBe(' ');
    expect(u.blankIndex).toBe(u.glyphs.length - 1);
  });
});
