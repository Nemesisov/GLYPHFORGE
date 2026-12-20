import { invoke } from '@tauri-apps/api/core';
import type { Platform } from './index';

/**
 * Desktop app (Tauri 2): native "Save as" dialog, file written by Rust (src-tauri/src/save.rs).
 * The bytes travel as a raw IPC body (no JSON/base64 detour), metadata as percent-encoded headers.
 */
export const desktopPlatform: Platform = {
  kind: 'desktop',
  async saveFile(data, opts) {
    const bytes = new Uint8Array(await data.arrayBuffer());
    const path = await invoke<string | null>('save_file', bytes, {
      headers: {
        'x-file-name': encodeURIComponent(opts.name),
        'x-filter-name': encodeURIComponent(opts.filterName),
        'x-filter-ext': encodeURIComponent(opts.extensions.join(',')),
      },
    });
    return path ? { saved: true, location: path } : { saved: false };
  },
};
