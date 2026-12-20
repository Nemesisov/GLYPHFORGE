/**
 * Settings store. Holds the immutable `RenderSettings` snapshot the engine reads every frame.
 * Undo/redo history, autosave and URL sharing arrive in Milestone 2.
 */
import { create } from 'zustand';
import { defaultSettings } from '../core/settings/defaults';
import type { RenderSettings } from '../core/settings/types';

export type SettingsSection = Exclude<keyof RenderSettings, 'version'>;

interface SettingsState {
  settings: RenderSettings;
  patch: <K extends SettingsSection>(section: K, values: Partial<RenderSettings[K]>) => void;
  replace: (settings: RenderSettings) => void;
  reset: () => void;
}

export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: defaultSettings(),
  patch: (section, values) =>
    set((state) => ({
      settings: { ...state.settings, [section]: { ...state.settings[section], ...values } },
    })),
  replace: (settings) => set({ settings }),
  reset: () => set({ settings: defaultSettings() }),
}));

/** Non-React access for the engine's frame loop. */
export function getSettings(): RenderSettings {
  return useSettingsStore.getState().settings;
}
