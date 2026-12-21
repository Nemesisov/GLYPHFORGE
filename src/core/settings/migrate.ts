/**
 * Turns any stored or imported settings object into a valid current `RenderSettings`:
 * ignores unknown keys and falls back to defaults for missing, wrongly-typed or unknown enum
 * values. Never throws — bad input simply yields defaults. (Used by autosave and settings import.)
 */
import { CHARSET_RAMPS, type CharsetId } from '../charsets/presets';
import { defaultSettings } from './defaults';
import type { RenderSettings } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const CHARSETS: readonly CharsetId[] = [
  ...Object.keys(CHARSET_RAMPS),
  'braille',
  'halfBlocks',
  'custom',
] as CharsetId[];

/** Allowed values of string fields that are enums, per section. */
const ENUMS: Record<string, Record<string, readonly string[]>> = {
  characters: { mode: ['ramp', 'braille', 'halfBlocks'], charset: CHARSETS },
  color: { mode: ['mono', 'gradient', 'original'] },
  rain: { direction: ['down', 'up', 'left', 'right'], charset: CHARSETS },
  subject: { mode: ['off', 'ai', 'luma', 'color', 'alpha'], background: ['empty', 'dimmed'] },
  flow: {
    direction: ['right', 'left', 'down', 'up', 'diagonal', 'radial'],
    wave: ['sine', 'triangle', 'sawtooth'],
  },
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Copy values from `src` that have the same primitive type as in `base` (and are valid). */
function mergeSection<T extends object>(base: T, src: unknown, section: string): T {
  if (!isObj(src)) return base;
  const out = { ...base } as Obj;
  for (const [k, def] of Object.entries(base)) {
    const v = src[k];
    if (v === undefined || typeof v !== typeof def) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    const allowed = ENUMS[section]?.[k];
    if (allowed && !allowed.includes(v as string)) continue;
    // Color fields keep their "#rrggbb" form (the GPU parser and the color inputs rely on it).
    if (typeof def === 'string' && HEX.test(def) && !HEX.test(v as string)) continue;
    out[k] = v;
  }
  return out as T;
}

export function migrateSettings(raw: unknown): RenderSettings {
  const d = defaultSettings();
  if (!isObj(raw)) return d;
  return {
    ...d,
    characters: mergeSection(d.characters, raw.characters, 'characters'),
    adjust: mergeSection(d.adjust, raw.adjust, 'adjust'),
    color: mergeSection(d.color, raw.color, 'color'),
    rain: mergeSection(d.rain, raw.rain, 'rain'),
    bloom: mergeSection(d.bloom, raw.bloom, 'bloom'),
    flow: mergeSection(d.flow, raw.flow, 'flow'),
    subject: mergeSection(d.subject, raw.subject, 'subject'),
  };
}
