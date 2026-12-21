import { randomSettings } from '../core/settings/random';
import { getSettings, useSettingsStore } from '../state/settings-store';

/** Replace the whole look with a random one (one undo step). */
export function randomizeLook(): void {
  useSettingsStore.getState().replace(randomSettings(getSettings()));
}
