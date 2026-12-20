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

/** mono = one color; gradient = shadow → midtone → highlight by brightness; original = image colors. */
export type ColorMode = 'mono' | 'gradient' | 'original';

export type RainDirection = 'down' | 'up' | 'left' | 'right';

export interface CharacterSettings {
  mode: GlyphMode;
  /** Ramp used in `ramp` mode. */
  charset: CharsetId;
  /** Own ramp (least → most ink), used when `charset === 'custom'`. */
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
  /** −1..1 master "Intensity": contrast, ink density, glow and saturation together. 0 = neutral. */
  intensity: number;
  /** Ordered (Bayer 4×4) dithering between neighbouring characters / dots. */
  dither: boolean;
}

export interface ColorSettings {
  mode: ColorMode;
  /** Character color in `mono` mode. */
  foreground: string;
  /** Gradient stops in `gradient` mode (dark, middle and bright image areas). */
  shadow: string;
  midtone: string;
  highlight: string;
  background: string;
  /** Transparent background (shown as a checkerboard in the preview, kept in PNG export). */
  transparent: boolean;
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

export type FlowDirection = 'right' | 'left' | 'down' | 'up' | 'diagonal' | 'radial';
export type FlowWave = 'sine' | 'triangle' | 'sawtooth';

/** Gradient flow: the gradient colors travel across the art (gradient color mode). */
export interface FlowSettings {
  enabled: boolean;
  /** Gradient cycles per second (0 = still). */
  speed: number;
  direction: FlowDirection;
  /** Shape of one cycle: smooth (sine), even ping-pong (triangle) or a hard wrap (sawtooth). */
  wave: FlowWave;
  /** Gradient repeats across the art. */
  scale: number;
  /** 0..1 — 0 = colors from brightness only, 1 = colors from the moving position only. */
  amount: number;
}

export interface RenderSettings {
  version: number;
  characters: CharacterSettings;
  adjust: AdjustSettings;
  color: ColorSettings;
  rain: RainSettings;
  bloom: BloomSettings;
  flow: FlowSettings;
}
