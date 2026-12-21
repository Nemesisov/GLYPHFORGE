/**
 * Development-only debug handle (window.__gf) for automated browser testing.
 * Not included in production builds (guarded by import.meta.env.DEV at the call site).
 */
import { useAppStore } from './state/app-store';
import { useSettingsStore } from './state/settings-store';
import { aiMasker } from './subject/ai-mask';
import { getEngine } from './ui/engine-ref';

export function installDevHooks(): void {
  Object.assign(window, {
    __gf: {
      settings: useSettingsStore,
      app: useAppStore,
      engine: getEngine,
      aiMasker,
    },
  });
}
