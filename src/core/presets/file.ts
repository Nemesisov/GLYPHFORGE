/**
 * Preset files (.json) for import / export. Format:
 * { "app": "glyphforge", "kind": "preset", "version": 1, "name": "…", "settings": { … } }
 * A bare settings object is accepted too. Settings always pass through `migrateSettings`.
 */
import { migrateSettings } from '../settings/migrate';
import { SETTINGS_VERSION, type RenderSettings } from '../settings/types';

export interface PresetFile {
  app: 'glyphforge';
  kind: 'preset';
  version: number;
  name: string;
  settings: RenderSettings;
}

export const MAX_PRESET_NAME = 48;

export function cleanPresetName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_PRESET_NAME);
}

export function toPresetFile(name: string, settings: RenderSettings): string {
  const file: PresetFile = {
    app: 'glyphforge',
    kind: 'preset',
    version: SETTINGS_VERSION,
    name: cleanPresetName(name),
    settings,
  };
  return JSON.stringify(file, null, 2);
}

export type ParseResult =
  { ok: true; name: string; settings: RenderSettings } | { ok: false; error: 'json' | 'format' };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parsePresetFile(text: string, fallbackName: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!isObj(raw)) return { ok: false, error: 'format' };
  const wrapped = raw.app === 'glyphforge' && isObj(raw.settings);
  const settingsRaw = wrapped ? raw.settings : raw;
  // A bare object must at least look like settings (one known section).
  const sections = ['characters', 'adjust', 'color', 'rain', 'bloom', 'flow', 'subject'];
  if (!isObj(settingsRaw) || !sections.some((k) => isObj(settingsRaw[k])))
    return { ok: false, error: 'format' };
  const name =
    cleanPresetName(wrapped && typeof raw.name === 'string' ? raw.name : fallbackName) || fallbackName;
  return { ok: true, name, settings: migrateSettings(settingsRaw) };
}
