import { BackendUnavailableError } from '../gpu/types';
import { strings } from '../i18n';

/** User-facing explanation of a GPU start-up failure. */
export function describeBackendError(err: unknown): string {
  const E = strings.perf.failures;
  if (err instanceof BackendUnavailableError) {
    return err.reasons.map((r) => (r === 'init-failed' ? E[r](err.detail) : E[r])).join(' ');
  }
  return E['init-failed'](err instanceof Error ? err.message : String(err));
}
