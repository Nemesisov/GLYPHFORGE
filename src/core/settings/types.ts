/**
 * The project settings model. One JSON-serializable object = what a preset stores.
 * Milestone 1 defines the subset the GPU prototype needs; later milestones extend it
 * (with a version bump + migration in `migrate.ts`).
 */
import type { CharsetId } from '../charsets/presets';

export const SETTINGS_VERSION = 1;

/** How a cell's glyph is chosen. */
export type GlyphMode =
  /** Luminance → index into a ramp of glyphs. */
  | 'ramp'
  /** 2×4 sub-pixels per cell → braille dot pattern (highest detail). */
  | 'braille'
  /** 1×2 sub-pixels per cell → ▀ ▄ █ with separate top/bottom colors. */
  | 'halfBlocks';

export type ColorMode = 'mono' | 'original';

export type RainDirection = 'down' | 'up' | 'left' | 'right';

export interface CharacterSettings {
  mode: GlyphMode;
  /** Ramp used in `ramp` mode. */
  charset: CharsetId;
  /** Used when `charset === 'custom'` — reserved for Milestone 4. */
  customChars: string;
  invert: boolean;
  fontFamily: string;
  fontWeight: number;
  /** Cell height / width. `0` = automatic from font metrics. */
  cellAspect: number;
}

export interface AdjustSettings {
  /** Number of character columns. */
  columns: number;
  /** −1..1, added after exposure. */
  brightness: number;
  /** 0..3, around mid grey. */
  contrast: number;
  /** 0.2..5. */
  gamma: number;
  /** −3..3 EV. */
  exposure: number;
  /** 0..2. */
  saturation: number;
  /** 0..1, sub-pixel on/off threshold for braille and mono half-blocks. */
  threshold: number;
}

export interface ColorSettings {
  mode: ColorMode;
  foreground: string;
  background: string;
}

export interface RainSettings {
  enabled: boolean;
  /** Head speed in cells per second. */
  speed: number;
  /** 0..1 — share of lanes that carry a stream at any time. */
  density: number;
  /** Trail length in cells. */
  trailLength: number;
  /** Glyph changes per second per cell. */
  mutationRate: number;
  /** 0..1 — how much of the image is permanently visible ("settled") between streams. */
  settle: number;
  headColor: string;
  trailColor: string;
  /** HDR intensity of the head glyph (>1 glows with bloom). */
  headBrightness: number;
  direction: RainDirection;
  charset: CharsetId;
}

export interface BloomSettings {
  enabled: boolean;
  /** 0..3 */
  strength: number;
  /** 0..1 — spread (number of blur levels / tap distance). */
  radius: number;
  /** 0..1 — brightness where glow starts. */
  threshold: number;
}

export interface RenderSettings {
  version: number;
  characters: CharacterSettings;
  adjust: AdjustSettings;
  color: ColorSettings;
  rain: RainSettings;
  bloom: BloomSettings;
}
