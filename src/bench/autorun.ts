/**
 * Development-only unattended benchmark: open `/?bench=auto` (optional `&pref=low-power`,
 * `&backend=webgl2`, `&export=0`) in any browser. Results are POSTed to the local Vite dev
 * server, which writes them to bench-results/ (git-ignored). Used to measure browsers that the
 * test automation cannot drive directly (Edge, Firefox, other machines on the LAN).
 * Never part of a production build.
 */
import type { BackendChoice } from '../gpu/detect';
import type { GpuPreference } from '../gpu/types';
import { strings } from '../i18n';
import { useAppStore } from '../state/app-store';
import { getSettings } from '../state/settings-store';
import { webglRendererString } from '../gpu/gpu-name';
import { getEngine } from '../ui/engine-ref';
import { gpuLabel } from '../ui/gpu-label';
import { reportToMarkdown, runBenchmark } from './benchmark';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined | false, timeoutMs: number): Promise<T> {
  const t0 = performance.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (performance.now() - t0 > timeoutMs) throw new Error('timeout');
    await wait(100);
  }
}

export async function maybeAutorunBenchmark(): Promise<void> {
  const q = new URLSearchParams(location.search);
  if (q.get('bench') !== 'auto') return;
  const pref = (q.get('pref') === 'low-power' ? 'low-power' : 'high-performance') satisfies GpuPreference;
  const backendParam = q.get('backend');
  const backend: BackendChoice =
    backendParam === 'webgpu' || backendParam === 'webgl2' ? backendParam : 'auto';
  const withExport = q.get('export') !== '0';

  const post = (body: unknown) =>
    fetch('/__bench', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  try {
    useAppStore.getState().set({ backendChoice: backend, gpuPreference: pref });
    const engine = await waitFor(() => {
      const s = useAppStore.getState();
      const e = getEngine();
      return s.backendStatus === 'ready' && s.gpuInfo?.preference === pref && e?.gpuBackend ? e : null;
    }, 30000);
    await wait(1500); // let the first frames settle (the benchmark brings its own test sources)
    const gpuBackend = engine.gpuBackend!;
    const report = await engine.withLoopSuspended(() =>
      runBenchmark(gpuBackend, {
        currentSource: engine.currentSource,
        names: strings.bench.scenario,
        gpuLabel: gpuLabel(gpuBackend.info),
      }),
    );

    let exportResult: Record<string, unknown> | null = null;
    if (withExport) {
      const ve = await import('../export/video-export');
      if (ve.hasWebCodecs()) {
        const settings = structuredClone(getSettings());
        settings.rain.enabled = true;
        settings.adjust.columns = 240;
        try {
          const r = await engine.withLoopSuspended(() =>
            ve.exportVideo({
              backend: gpuBackend,
              settings,
              source: { kind: 'synthetic', width: 3840, height: 2160 },
              width: 3840,
              height: 2160,
              fps: 60,
              durationSec: 5,
              codec: 'avc',
            }),
          );
          exportResult = {
            fps: r.fps,
            realtime: r.realtime,
            codec: r.codecString,
            hardware: r.hardware,
            framerateHint: r.framerateHint,
            mbit: r.bitrate / 1e6,
          };
        } catch (err) {
          exportResult = { error: err instanceof Error ? err.message : String(err) };
        }
      } else {
        exportResult = { error: 'WebCodecs not available' };
      }
    }
    await post({
      ok: true,
      ua: navigator.userAgent,
      report,
      markdown: reportToMarkdown(report),
      export: exportResult,
      gpu: gpuBackend.info,
      webglRenderer: webglRendererString(pref),
    });
    document.title = 'BENCH DONE';
  } catch (err) {
    await post({
      ok: false,
      ua: navigator.userAgent,
      error: err instanceof Error ? err.message : String(err),
      app: useAppStore.getState().backendError,
    });
    document.title = 'BENCH FAILED';
  }
}
