/** Loading sources from UI actions, with user-facing (English) error messages. */
import { strings } from '../i18n';
import {
  classifyFile,
  loadImageSource,
  loadVideoSource,
  openWebcam,
  SourceError,
  syntheticSource,
  type SourceHandle,
} from '../media/sources';
import { useAppStore } from '../state/app-store';
import { getEngine } from './engine-ref';

function describeError(err: unknown, name: string): string {
  const e = strings.source.errors;
  if (err instanceof SourceError) {
    switch (err.code) {
      case 'unsupported':
        return e.unsupported(name);
      case 'decode':
        return e.decode(name);
      case 'network':
        return e.network(name);
      case 'camera-denied':
        return e.cameraDenied;
      case 'camera-missing':
        return e.cameraMissing;
      case 'camera-failed':
        return e.cameraFailed;
    }
  }
  return e.decode(name);
}

async function activate(load: () => Promise<SourceHandle>, name: string): Promise<void> {
  const set = useAppStore.getState().set;
  set({ sourceLoading: true, sourceError: null });
  try {
    const handle = await load();
    getEngine()?.setSource(handle);
    set({
      source: {
        kind: handle.kind,
        name: handle.name,
        width: handle.width,
        height: handle.height,
        ...(handle.loopSeconds ? { loopSeconds: handle.loopSeconds } : {}),
      },
      sourceLoading: false,
    });
  } catch (err) {
    console.warn('[GLYPHFORGE] source failed', err);
    set({ sourceLoading: false, sourceError: describeError(err, name) });
  }
}

export function loadFile(file: File): Promise<void> {
  const kind = classifyFile(file);
  if (!kind) {
    useAppStore.getState().set({ sourceError: strings.source.errors.unsupported(file.name) });
    return Promise.resolve();
  }
  return activate(
    () => (kind === 'image' ? loadImageSource(file, file.name) : loadVideoSource(file, file.name)),
    file.name,
  );
}

export function loadUrl(url: string, name: string, kind: 'image' | 'video'): Promise<void> {
  return activate(() => (kind === 'image' ? loadImageSource(url, name) : loadVideoSource(url, name)), name);
}

export function startWebcam(width: number, height: number): Promise<void> {
  return activate(() => openWebcam({ width, height, frameRate: 60 }), strings.source.webcam);
}

export function startSynthetic(width: number, height: number): Promise<void> {
  const name = strings.source.syntheticName(width, height);
  return activate(async () => syntheticSource(width, height, name), name);
}

const ACCEPT = 'image/*,video/*,.mov,.mkv,.svg,.tif,.tiff,.psd';

/** Shows the system file picker (also used by Ctrl+O and the top bar). */
export function openFilePicker(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ACCEPT;
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) void loadFile(f);
  };
  input.click();
}
