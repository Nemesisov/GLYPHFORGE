/**
 * Turns any stored or imported settings object into a valid current `RenderSettings`:
 * ignores unknown keys and falls back to defaults for missing or wrongly-typed values.
 * Never throws — bad input simply yields defaults. (Used by autosave and settings import.)
 */
import { defaultSettings } from './defaults';
import type { RenderSettings } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Copy values from `src` that have the same primitive type as in `base`. */
function mergeSection<T extends object>(base: T, src: unknown): T {
  if (!isObj(src)) return base;
  const out = { ...base } as Obj;
  for (const [k, def] of Object.entries(base)) {
    const v = src[k];
    if (v === undefined || typeof v !== typeof def) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    out[k] = v;
  }
  return out as T;
}

export function migrateSettings(raw: unknown): RenderSettings {
  const d = defaultSettings();
  if (!isObj(raw)) return d;
  return {
    ...d,
    characters: mergeSection(d.characters, raw.characters),
    adjust: mergeSection(d.adjust, raw.adjust),
    color: mergeSection(d.color, raw.color),
    rain: mergeSection(d.rain, raw.rain),
    bloom: mergeSection(d.bloom, raw.bloom),
  };
}
