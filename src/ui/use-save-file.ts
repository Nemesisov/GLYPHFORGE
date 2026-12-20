import { useCallback, useState } from 'react';
import { strings } from '../i18n';
import { platformKind, saveFile, type SaveOptions } from '../platform';

/**
 * Save a blob through the platform adapter and keep a status line for the UI
 * ("Saved to C:\…" in the desktop app; nothing to report for a browser download).
 */
export function useSaveFile() {
  const [message, setMessage] = useState<string | null>(null);
  const save = useCallback(async (data: Blob, opts: SaveOptions) => {
    setMessage(null);
    try {
      const r = await saveFile(data, opts);
      if (r.saved && r.location) setMessage(strings.common.savedTo(r.location));
    } catch (err) {
      setMessage(strings.common.saveFailed(err instanceof Error ? err.message : String(err)));
    }
  }, []);
  const label = platformKind() === 'desktop' ? strings.common.saveAs : strings.common.download;
  return { save, message, label };
}
