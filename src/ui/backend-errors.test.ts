import { describe, expect, it } from 'vitest';
import { BackendUnavailableError } from '../gpu/types';
import { describeBackendError } from './backend-errors';

describe('describeBackendError', () => {
  it('explains every failed backend in plain English', () => {
    const msg = describeBackendError(
      new BackendUnavailableError('webgl2', ['webgpu-no-adapter', 'webgl2-missing']),
    );
    expect(msg).toContain('WebGPU found no usable graphics adapter.');
    expect(msg).toContain('WebGL2 is not available');
  });

  it('keeps technical details for unexpected failures', () => {
    expect(describeBackendError(new BackendUnavailableError('webgpu', ['init-failed'], 'shader x'))).toBe(
      'The GPU backend failed to start (shader x).',
    );
    expect(describeBackendError(new Error('boom'))).toBe('The GPU backend failed to start (boom).');
  });
});
