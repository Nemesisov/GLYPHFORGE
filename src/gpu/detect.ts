/**
 * Backend selection: WebGPU first, WebGL2 as fallback (CPU as last resort arrives in Milestone 2).
 */
import { BackendUnavailableError, type BackendKind, type GpuBackend, type GpuPreference } from './types';

export type BackendChoice = 'auto' | Exclude<BackendKind, 'cpu'>;

function asFailure(backend: BackendKind, err: unknown): BackendUnavailableError {
  if (err instanceof BackendUnavailableError) return err;
  return new BackendUnavailableError(
    backend,
    ['init-failed'],
    err instanceof Error ? err.message : String(err),
  );
}

export async function createBackend(choice: BackendChoice, preference: GpuPreference): Promise<GpuBackend> {
  const failures: BackendUnavailableError[] = [];
  if (choice === 'auto' || choice === 'webgpu') {
    try {
      const { WebGpuBackend } = await import('./webgpu/backend');
      return await WebGpuBackend.create(preference);
    } catch (err) {
      const failure = asFailure('webgpu', err);
      if (choice === 'webgpu') throw failure;
      failures.push(failure);
      console.warn('[GLYPHFORGE] WebGPU unavailable, trying WebGL2.', err);
    }
  }
  try {
    const { WebGl2Backend } = await import('./webgl2/backend');
    return await WebGl2Backend.create(preference);
  } catch (err) {
    failures.push(asFailure('webgl2', err));
    throw new BackendUnavailableError(
      'webgl2',
      failures.flatMap((f) => f.reasons),
      failures
        .map((f) => f.detail)
        .filter(Boolean)
        .join(' / '),
    );
  }
}

export function hasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu;
}
