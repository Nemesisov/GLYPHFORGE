/**
 * Built-in presets. Each is a partial override on top of the defaults, so new settings fields keep
 * their defaults. The first four reproduce the reference looks in `reference/` (README there).
 */
import { defaultSettings } from '../settings/defaults';
import { migrateSettings } from '../settings/migrate';
import type { RenderSettings } from '../settings/types';

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export type BuiltinPresetId =
  'default' | 'neonDither' | 'glowFigure' | 'whitePixels' | 'inkOnPaper' | 'matrixRain' | 'amberTerminal';

export interface BuiltinPreset {
  id: BuiltinPresetId;
  /** Swatch colors for the preset button: [background, ink]. */
  swatch: [string, string];
  overrides: DeepPartial<RenderSettings>;
}

export const BUILTIN_PRESETS: readonly BuiltinPreset[] = [
  { id: 'default', swatch: ['#050807', '#d8ffe9'], overrides: {} },
  {
    // Reference 01: navy background, magenta dither dots, pale-cyan highlights.
    id: 'neonDither',
    swatch: ['#0e0620', '#ff2d78'],
    overrides: {
      characters: { mode: 'ramp', charset: 'custom', customChars: ' ■', cellAspect: 1 },
      adjust: { columns: 180, contrast: 1.15, gamma: 1.6, brightness: 0.04, dither: true },
      color: {
        mode: 'gradient',
        shadow: '#e0185f',
        midtone: '#ff2d78',
        highlight: '#d8fbff',
        background: '#0e0620',
        transparent: false,
      },
      bloom: { enabled: false },
    },
  },
  {
    // Reference 02: pure black, sparse white symbols with a strong glow.
    id: 'glowFigure',
    swatch: ['#000000', '#f4f4f4'],
    overrides: {
      characters: { mode: 'ramp', charset: 'custom', customChars: ' _-/=≈⁘' },
      // Thin bright strokes average to a low cell brightness → exposure + gamma lift them.
      adjust: { columns: 110, contrast: 1.2, gamma: 1.6, exposure: 1.2 },
      color: { mode: 'mono', foreground: '#f4f4f4', background: '#000000', transparent: false },
      bloom: { enabled: true, strength: 1.6, radius: 0.75, threshold: 0.3 },
      // "Only the subject is drawn": the dark background stays empty.
      subject: { mode: 'luma', threshold: 0.06, softness: 0.03, background: 'empty' },
    },
  },
  {
    // Reference 03: black background, white square pixels of different sizes.
    id: 'whitePixels',
    swatch: ['#000000', '#ffffff'],
    overrides: {
      characters: { mode: 'ramp', charset: 'squares', cellAspect: 1 },
      adjust: { columns: 150, contrast: 1.6, gamma: 0.9 },
      color: { mode: 'mono', foreground: '#ffffff', background: '#000000', transparent: false },
      bloom: { enabled: false },
    },
  },
  {
    // Reference 04: cream paper, near-black ink, dense characters for dark areas.
    id: 'inkOnPaper',
    swatch: ['#f2efe6', '#1b1b1b'],
    overrides: {
      characters: { mode: 'ramp', charset: 'standard', invert: true },
      adjust: { columns: 110, contrast: 1.5, gamma: 1.05 },
      color: { mode: 'mono', foreground: '#1b1b1b', background: '#f2efe6', transparent: false },
      bloom: { enabled: false },
    },
  },
  {
    id: 'matrixRain',
    swatch: ['#020703', '#22ff77'],
    overrides: {
      characters: { mode: 'ramp', charset: 'katakana' },
      adjust: { columns: 140 },
      color: { mode: 'mono', foreground: '#22ff77', background: '#020703', transparent: false },
      rain: { enabled: true },
      bloom: { enabled: true, strength: 0.9 },
    },
  },
  {
    id: 'amberTerminal',
    swatch: ['#120a02', '#ffb000'],
    overrides: {
      characters: { mode: 'ramp', charset: 'detailed' },
      adjust: { columns: 160, contrast: 1.2 },
      color: {
        mode: 'gradient',
        shadow: '#5a3200',
        midtone: '#ffb000',
        highlight: '#fff1c4',
        background: '#120a02',
        transparent: false,
      },
      bloom: { enabled: true, strength: 0.7, threshold: 0.5 },
    },
  },
];

function merge(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) && b && typeof b === 'object'
        ? merge(b as Record<string, unknown>, v as Record<string, unknown>)
        : v;
  }
  return out;
}

/** Full, validated settings for a built-in preset. */
export function builtinPresetSettings(id: BuiltinPresetId): RenderSettings {
  const p = BUILTIN_PRESETS.find((x) => x.id === id) ?? BUILTIN_PRESETS[0]!;
  return migrateSettings(merge(defaultSettings() as unknown as Record<string, unknown>, p.overrides));
}
