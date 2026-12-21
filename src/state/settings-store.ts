/**
 * Settings store: the immutable `RenderSettings` snapshot the engine reads every frame,
 * with undo/redo history and autosave (localStorage, restored on the next start).
 */
import { create } from 'zustand';
import { History } from '../core/history/history';
import { defaultSettings } from '../core/settings/defaults';
import { migrateSettings } from '../core/settings/migrate';
import type { RenderSettings } from '../core/settings/types';

export type SettingsSection = Exclude<keyof RenderSettings, 'version'>;

const STORAGE_KEY = 'glyphforge.settings';
const SAVE_DELAY_MS = 400;

function loadSaved(): RenderSettings {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? migrateSettings(JSON.parse(raw)) : defaultSettings();
  } catch {
    return defaultSettings();
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pending: RenderSettings | null = null;

function saveNow(): void {
  clearTimeout(saveTimer);
  if (!pending) return;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Storage full or disabled (private mode): the app keeps working without autosave.
  }
  pending = null;
}

function scheduleSave(settings: RenderSettings): void {
  pending = settings;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
}

// Closing the window right after a change must not lose it.
globalThis.addEventListener?.('pagehide', saveNow);

const history = new History<RenderSettings>();

interface SettingsState {
  settings: RenderSettings;
  canUndo: boolean;
  canRedo: boolean;
  /** Change values of one section. Rapid changes of the same keys merge into one undo step. */
  patch: <K extends SettingsSection>(section: K, values: Partial<RenderSettings[K]>) => void;
  /** Replace everything (preset, import) as one undo step. */
  replace: (settings: RenderSettings) => void;
  reset: () => void;
  undo: () => void;
  redo: () => void;
}

export const useSettingsStore = create<SettingsState>()((set, get) => {
  const commit = (next: RenderSettings) => {
    set({ settings: next, canUndo: history.canUndo, canRedo: history.canRedo });
    scheduleSave(next);
  };
  return {
    settings: loadSaved(),
    canUndo: false,
    canRedo: false,
    patch: (section, values) => {
      const prev = get().settings;
      history.record(prev, `${section}:${Object.keys(values).sort().join(',')}`);
      commit({ ...prev, [section]: { ...prev[section], ...values } });
    },
    replace: (settings) => {
      history.record(get().settings);
      history.breakMerge();
      commit(settings);
    },
    reset: () => get().replace(defaultSettings()),
    undo: () => {
      const prev = history.undo(get().settings);
      if (prev) commit(prev);
    },
    redo: () => {
      const next = history.redo(get().settings);
      if (next) commit(next);
    },
  };
});

/** Non-React access for the engine's frame loop. */
export function getSettings(): RenderSettings {
  return useSettingsStore.getState().settings;
}
