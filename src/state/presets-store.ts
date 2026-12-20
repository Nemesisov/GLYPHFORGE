/**
 * The user's own presets, kept in localStorage (on this computer only) and validated on load.
 */
import { create } from 'zustand';
import { cleanPresetName } from '../core/presets/file';
import { migrateSettings } from '../core/settings/migrate';
import type { RenderSettings } from '../core/settings/types';

export interface UserPreset {
  id: string;
  name: string;
  settings: RenderSettings;
}

const STORAGE_KEY = 'glyphforge.presets';
export const MAX_USER_PRESETS = 100;

function load(): UserPreset[] {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
      .map((p, i) => ({
        id: typeof p.id === 'string' ? p.id : `p${i}`,
        name: cleanPresetName(typeof p.name === 'string' ? p.name : '') || `Preset ${i + 1}`,
        settings: migrateSettings(p.settings),
      }))
      .slice(0, MAX_USER_PRESETS);
  } catch {
    return [];
  }
}

function persist(list: UserPreset[]): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage full or disabled: presets stay for this session only.
  }
}

interface PresetsState {
  presets: UserPreset[];
  /** Adds (or replaces a preset with the same name). Returns the stored preset. */
  save: (name: string, settings: RenderSettings) => UserPreset;
  remove: (id: string) => UserPreset | null;
  /** Put a removed preset back at its old position. */
  restore: (preset: UserPreset, index: number) => void;
}

export const usePresetsStore = create<PresetsState>()((set, get) => ({
  presets: load(),
  save: (name, settings) => {
    const clean = cleanPresetName(name) || 'Preset';
    const existing = get().presets.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    const preset: UserPreset = {
      id: existing?.id ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      settings: structuredClone(settings),
    };
    const list = existing
      ? get().presets.map((p) => (p.id === existing.id ? preset : p))
      : [...get().presets, preset].slice(-MAX_USER_PRESETS);
    persist(list);
    set({ presets: list });
    return preset;
  },
  remove: (id) => {
    const found = get().presets.find((p) => p.id === id) ?? null;
    const list = get().presets.filter((p) => p.id !== id);
    persist(list);
    set({ presets: list });
    return found;
  },
  restore: (preset, index) => {
    const list = get().presets.filter((p) => p.id !== preset.id);
    list.splice(Math.min(Math.max(0, index), list.length), 0, preset);
    persist(list);
    set({ presets: list });
  },
}));
