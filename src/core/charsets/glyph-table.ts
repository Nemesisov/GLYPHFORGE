/**
 * The glyph table lists every glyph the GPU atlas must contain for the current settings, in atlas
 * order, plus the index ranges the shaders use. Cell buffers store indices into this table, so the
 * same table turns a GPU readback into text.
 */
import type { RenderSettings } from '../settings/types';
import { allBrailleGlyphs } from './braille';
import { CHARSET_RAMPS, HALF_BLOCK_GLYPHS, splitGlyphs, uniqueGlyphs, type CharsetId } from './presets';

export interface GlyphTable {
  glyphs: string[];
  rampStart: number;
  rampCount: number;
  rainStart: number;
  rainCount: number;
  /** Start of the 256 braille glyphs (index + bitmask), or −1 if absent. */
  brailleStart: number;
  /** Start of the 4 half-block glyphs [space, ▀, ▄, █], or −1 if absent. */
  halfStart: number;
  /** Stable identity for caching atlases. */
  key: string;
}

/** Ramp glyphs for a charset id; special (sub-cell) charsets fall back to the standard ramp. */
export function rampGlyphs(charset: CharsetId, customChars = ''): string[] {
  if (charset === 'braille' || charset === 'halfBlocks') return splitGlyphs(CHARSET_RAMPS.standard);
  const custom = customChars.length > 0 ? uniqueGlyphs(splitGlyphs(customChars)) : null;
  return custom ?? uniqueGlyphs(splitGlyphs(CHARSET_RAMPS[charset]));
}

export function buildGlyphTable(settings: RenderSettings): GlyphTable {
  const glyphs: string[] = [];
  const add = (list: readonly string[]) => {
    const start = glyphs.length;
    glyphs.push(...list);
    return start;
  };

  const { characters, rain } = settings;
  const ramp = rampGlyphs(characters.charset, characters.customChars);
  const rampStart = add(ramp);

  let rainStart = -1;
  let rainCount = 0;
  if (rain.enabled) {
    const rainGlyphs = rampGlyphs(rain.charset).filter((g) => g.trim().length > 0);
    rainCount = rainGlyphs.length;
    rainStart = add(rainGlyphs);
  }

  const brailleStart = characters.mode === 'braille' ? add(allBrailleGlyphs()) : -1;
  const halfStart = characters.mode === 'halfBlocks' ? add(HALF_BLOCK_GLYPHS) : -1;

  return {
    glyphs,
    rampStart,
    rampCount: ramp.length,
    rainStart: Math.max(0, rainStart),
    rainCount,
    brailleStart,
    halfStart,
    key: glyphs.join('\u0000'),
  };
}
