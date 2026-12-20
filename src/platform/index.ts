/**
 * Platform adapter (PROMPT.md §1): everything that differs between the browser and the desktop app
 * (Tauri 2) goes through here, so core, GPU and export code stay platform-agnostic.
 * Each implementation is loaded on demand, so the browser build never loads desktop code.
 */

export type PlatformKind = 'web' | 'desktop';

export interface SaveOptions {
  /** Suggested file name including the extension. */
  name: string;
  /** Label of the file-type filter in the native "Save as" dialog, e.g. "MP4 video". */
  filterName: string;
  /** Extensions without dots, e.g. `['mp4']`. */
  extensions: string[];
}

/** `saved: false` = the user cancelled. `location` = full path, when the platform knows it. */
export type SaveResult = { saved: true; location?: string } | { saved: false };

export interface Platform {
  readonly kind: PlatformKind;
  saveFile(data: Blob, opts: SaveOptions): Promise<SaveResult>;
}

/** True inside the Tauri desktop app (its IPC bridge is injected before any page script runs). */
export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function platformKind(): PlatformKind {
  return isDesktop() ? 'desktop' : 'web';
}

let platform: Promise<Platform> | null = null;

export function getPlatform(): Promise<Platform> {
  platform ??= isDesktop()
    ? import('./desktop').then((m) => m.desktopPlatform)
    : import('./web').then((m) => m.webPlatform);
  return platform;
}

export async function saveFile(data: Blob, opts: SaveOptions): Promise<SaveResult> {
  return (await getPlatform()).saveFile(data, opts);
}
