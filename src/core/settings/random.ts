/**
 * "Randomize": a random but usually good-looking look. Every settings section is randomized
 * (characters, adjustments, colours, rain, glow, flow, subject); colours come from one random hue so
 * the palette fits together, and ranges are kept inside what produces a readable picture.
 * Pure and seedable (tests pass their own `rand`); the result always goes through `migrateSettings`.
 */
import type { CharsetId } from '../charsets/presets';
import { migrateSettings } from './migrate';
import type {
  ColorMode,
  FlowDirection,
  FlowWave,
  GlyphMode,
  RainDirection,
  RenderSettings,
  SubjectMode,
} from './types';

export type Rand = () => number;

/** Small, fast seedable PRNG (mulberry32). */
export function seededRand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ramps that look good as random "custom" characters. */
const CUSTOM_RAMPS = [' .:-=+*#%@', ' ░▒▓█', ' ·•●', ' ■', ' _-/=≈⁘', ' .oO0', ' ⠁⠃⠇⡇⣇⣧⣷⣿', ' ×+✦★'];

const RAMP_CHARSETS: CharsetId[] = [
  'standard',
  'detailed',
  'simple',
  'letters',
  'numbers',
  'symbols',
  'binary',
  'hex',
  'blocks',
  'box',
  'katakana',
  'dots',
  'slashes',
  'squares',
  'custom',
];
const RAIN_CHARSETS: CharsetId[] = ['katakana', 'binary', 'hex', 'letters', 'numbers', 'symbols'];

function hslHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const lig = Math.min(1, Math.max(0, l));
  const k = (n: number) => (n + hue / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export function randomSettings(base: RenderSettings, rand: Rand = Math.random): RenderSettings {
  const r = (min: number, max: number) => min + (max - min) * rand();
  const ri = (min: number, max: number) => Math.round(r(min, max));
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(rand() * list.length))]!;
  const chance = (p: number) => rand() < p;
  // `+ 0` turns -0 into 0 (JSON round trips would otherwise differ).
  const round = (x: number, step = 0.01) => Math.round(x / step) * step + 0;

  // ---- colours: one base hue, optional complementary accent
  const hue = r(0, 360);
  const accent = hue + pick([0, 30, 150, 180, 210]);
  const light = chance(0.2); // "paper" look: dark ink on a light background
  const background = light
    ? hslHex(hue, r(0.1, 0.35), r(0.88, 0.95))
    : hslHex(hue, r(0.2, 0.6), r(0.02, 0.08));
  const colorMode: ColorMode = pick(['mono', 'gradient', 'gradient', 'original']);

  const mode: GlyphMode = pick(['ramp', 'ramp', 'ramp', 'braille', 'halfBlocks']);
  const charset = pick(RAMP_CHARSETS);
  const flowOn = colorMode === 'gradient' && chance(0.45);
  const rainOn = !light && chance(0.3);
  const subjectMode: SubjectMode = pick(['off', 'off', 'off', 'luma', 'ai']);

  const next: RenderSettings = {
    ...base,
    characters: {
      ...base.characters,
      mode,
      charset,
      customChars: charset === 'custom' ? pick(CUSTOM_RAMPS) : base.characters.customChars,
      invert: light,
      cellAspect: chance(0.25) ? 1 : 0,
    },
    adjust: {
      ...base.adjust,
      columns: ri(80, 220),
      brightness: round(r(-0.05, 0.2)),
      contrast: round(r(1, 1.7)),
      gamma: round(r(0.7, 1.6)),
      exposure: round(r(-0.5, 1), 0.1),
      saturation: round(r(0.6, 1.6)),
      threshold: round(r(0.35, 0.65)),
      intensity: round(r(-0.1, 0.5)),
      dither: chance(0.3),
    },
    color: {
      ...base.color,
      mode: colorMode,
      foreground: light ? hslHex(hue, r(0.3, 0.7), r(0.08, 0.2)) : hslHex(accent, r(0.4, 1), r(0.7, 0.9)),
      shadow: light ? hslHex(hue, r(0.5, 0.9), r(0.15, 0.3)) : hslHex(hue, r(0.6, 1), r(0.15, 0.3)),
      midtone: hslHex(accent, r(0.7, 1), r(0.45, 0.6)),
      highlight: light
        ? hslHex(accent, r(0.6, 1), r(0.35, 0.5))
        : hslHex(accent + 30, r(0.3, 0.9), r(0.8, 0.95)),
      background,
      transparent: false,
    },
    rain: {
      ...base.rain,
      enabled: rainOn,
      speed: ri(8, 32),
      density: round(r(0.3, 0.9)),
      trailLength: ri(8, 30),
      mutationRate: ri(2, 12),
      settle: round(r(0.1, 0.7)),
      headColor: hslHex(accent, r(0.1, 0.4), r(0.9, 0.97)),
      trailColor: hslHex(accent, r(0.7, 1), r(0.45, 0.6)),
      headBrightness: round(r(1.2, 2.5), 0.1),
      direction: pick<RainDirection>(['down', 'down', 'down', 'up', 'left', 'right']),
      charset: pick(RAIN_CHARSETS),
    },
    bloom: {
      ...base.bloom,
      enabled: !light && chance(0.6),
      strength: round(r(0.4, 1.6)),
      radius: round(r(0.3, 0.8)),
      threshold: round(r(0.3, 0.7)),
    },
    flow: {
      ...base.flow,
      enabled: flowOn,
      speed: round(r(0.1, 0.6)),
      direction: pick<FlowDirection>(['right', 'left', 'down', 'up', 'diagonal', 'radial']),
      wave: pick<FlowWave>(['sine', 'triangle', 'sawtooth']),
      scale: round(r(0.5, 2.5), 0.1),
      amount: round(r(0.4, 1)),
    },
    subject: {
      ...base.subject,
      mode: subjectMode,
      threshold: round(r(0.06, 0.25)),
      confidence: round(r(0.35, 0.65)),
      softness: round(r(0.02, 0.1)),
      invert: false,
      background: chance(0.5) ? 'empty' : 'dimmed',
      dim: round(r(0.1, 0.35)),
    },
  };
  return migrateSettings(next);
}
