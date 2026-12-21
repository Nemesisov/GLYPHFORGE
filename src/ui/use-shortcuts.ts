import { useEffect } from 'react';
import { useSettingsStore } from '../state/settings-store';
import { useAppStore } from '../state/app-store';
import { loadFile, openFilePicker } from './source-actions';
import { toggleVideo, ZOOM_STEP, zoomActions } from './view-actions';
import { randomizeLook } from './look-actions';

/** True while the user types in a text field (shortcuts must not steal those keys). */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return type !== 'range' && type !== 'checkbox' && type !== 'color' && type !== 'button';
  }
  return false;
}

/**
 * Global shortcuts: Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (undo/redo), Ctrl+O (open), Ctrl+V (paste an
 * image or video file), F (fit), 1 (100 %), + / − (zoom), Space (play/pause video), R (randomize).
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (ctrl && key === 'z' && !isTyping(e.target)) {
        e.preventDefault();
        if (e.shiftKey) useSettingsStore.getState().redo();
        else useSettingsStore.getState().undo();
        return;
      }
      if (ctrl && key === 'y' && !isTyping(e.target)) {
        e.preventDefault();
        useSettingsStore.getState().redo();
        return;
      }
      if (ctrl && key === 'o') {
        e.preventDefault();
        openFilePicker();
        return;
      }
      if (ctrl || e.altKey || isTyping(e.target)) return;
      const hasSource = useAppStore.getState().source !== null;
      if (key === 'r') randomizeLook();
      else if (key === 'f' && hasSource) zoomActions.fit();
      else if (key === '1' && hasSource) zoomActions.natural();
      else if ((key === '+' || key === '=') && hasSource) zoomActions.step(ZOOM_STEP);
      else if ((key === '-' || key === '_') && hasSource) zoomActions.step(1 / ZOOM_STEP);
      else if (key === ' ' && (e.target as HTMLElement | null)?.tagName !== 'BUTTON') {
        if (toggleVideo()) e.preventDefault();
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const file = [...(e.clipboardData?.files ?? [])][0];
      if (file) {
        e.preventDefault();
        void loadFile(file);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, []);
}
