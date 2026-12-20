import { useState } from 'react';
import { reportToMarkdown, runBenchmark, type BenchReport } from '../../bench/benchmark';
import { browserLabel, webviewLabel } from '../../bench/environment';
import type { BackendChoice } from '../../gpu/detect';
import type { GpuPreference } from '../../gpu/types';
import { ExportPanel } from './ExportPanel';
import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { isDesktop } from '../../platform';
import { Button, Section, Select, Stat } from '../components/controls';
import { describeBackendError } from '../backend-errors';
import { getEngine } from '../engine-ref';
import { gpuLabel } from '../gpu-label';
import { useSaveFile } from '../use-save-file';

const S = strings;
const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);

const runtime = isDesktop() ? S.perf.runtimeDesktop(webviewLabel()) : S.perf.runtimeWeb(browserLabel());

function PerformanceSection() {
  const info = useAppStore((s) => s.gpuInfo);
  const stats = useAppStore((s) => s.stats);
  const choice = useAppStore((s) => s.backendChoice);
  const pref = useAppStore((s) => s.gpuPreference);
  const status = useAppStore((s) => s.backendStatus);
  const set = useAppStore((s) => s.set);
  const [draftChoice, setDraftChoice] = useState<BackendChoice>(choice);
  const [draftPref, setDraftPref] = useState<GpuPreference>(pref);

  const maxStage = Math.max(0.001, ...(stats?.gpu?.map((s) => s.ms) ?? [0]));
  return (
    <Section title={S.sections.performance} defaultOpen={false}>
      <Stat label={S.perf.runtime} value={runtime} />
      <Stat
        label={S.perf.active}
        value={info ? S.perf.backends[info.backend] : status === 'starting' ? S.perf.starting : S.common.none}
      />
      <Stat
        label={S.perf.gpu}
        value={<span className="gpu-name">{info ? gpuLabel(info) : S.common.none}</span>}
        hint={info?.description}
      />
      <Stat label={S.perf.fps} hint={S.perf.fpsHint} value={stats ? f1(stats.fps) : S.common.none} />
      <Stat label={S.perf.cpu} value={stats ? S.common.ms(f2(stats.cpuMs)) : S.common.none} />
      <Stat
        label={S.perf.gpuTotal}
        hint={S.perf.gpuTotalHint}
        value={stats?.gpuTotalMs != null ? S.common.ms(f2(stats.gpuTotalMs)) : S.common.none}
      />
      {stats?.gpu ? (
        <div className="stage-bars" aria-label={S.perf.stages}>
          {stats.gpu.map((s) => (
            <div key={s.name} className="stage-bar">
              <span className="stage-bar-name">{S.perf.stageNames[s.name] ?? s.name}</span>
              <span className="stage-bar-track">
                <span className="stage-bar-fill" style={{ width: `${(s.ms / maxStage) * 100}%` }} />
              </span>
              <span className="stage-bar-ms">{f2(s.ms)}</span>
            </div>
          ))}
        </div>
      ) : (
        info && !info.timestamps && <p className="hint">{S.perf.noTimestamps}</p>
      )}
      <Stat
        label={S.perf.sourceSize}
        value={stats?.sourceW ? S.common.px(stats.sourceW, stats.sourceH) : S.common.none}
      />
      <Stat
        label={S.perf.grid}
        value={stats?.grid ? S.common.px(stats.grid.cols, stats.grid.rows) : S.common.none}
      />
      <Stat
        label={S.perf.output}
        value={
          stats?.layout
            ? S.common.px(Math.round(stats.layout.frameW), Math.round(stats.layout.frameH))
            : S.common.none
        }
      />
      <Select<BackendChoice>
        label={S.perf.backend}
        value={draftChoice}
        options={(['auto', 'webgpu', 'webgl2'] as const).map((v) => ({
          value: v,
          label: S.perf.backends[v],
        }))}
        onChange={setDraftChoice}
      />
      <Select<GpuPreference>
        label={S.perf.gpuPreference}
        tooltip={S.perf.gpuPreferenceHint}
        value={draftPref}
        options={(['high-performance', 'low-power'] as const).map((v) => ({
          value: v,
          label: S.perf.gpuPreferences[v],
        }))}
        onChange={setDraftPref}
      />
      <Button
        onClick={() => {
          if (draftChoice === choice && draftPref === pref) {
            // Same settings: force a restart by toggling through the store.
            set({ backendChoice: draftChoice, gpuPreference: draftPref });
            void getEngine()
              ?.init(draftChoice, draftPref)
              .then((gpuInfo) => set({ gpuInfo, backendStatus: 'ready' }))
              .catch((e: unknown) => set({ backendStatus: 'error', backendError: describeBackendError(e) }));
          } else {
            set({ backendChoice: draftChoice, gpuPreference: draftPref });
          }
        }}
      >
        {S.perf.restart}
      </Button>
    </Section>
  );
}

function BenchmarkSection() {
  const [progress, setProgress] = useState<string | null>(null);
  const [report, setReport] = useState<BenchReport | null>(null);
  const [copied, setCopied] = useState(false);
  const saver = useSaveFile();

  const run = async () => {
    const engine = getEngine();
    const backend = engine?.gpuBackend;
    if (!engine || !backend) return;
    setReport(null);
    const r = await engine.withLoopSuspended(() =>
      runBenchmark(backend, {
        currentSource: engine.currentSource,
        names: S.bench.scenario,
        gpuLabel: gpuLabel(backend.info),
        onProgress: (i, n, name) => setProgress(S.bench.running(i, n, name)),
      }),
    );
    setProgress(null);
    setReport(r);
    console.info('[GLYPHFORGE] benchmark\n' + reportToMarkdown(r));
  };

  return (
    <Section title={S.sections.benchmark} defaultOpen={false}>
      <p className="hint">{S.bench.hint}</p>
      <Button variant="primary" onClick={() => void run()} disabled={progress !== null}>
        {S.bench.run}
      </Button>
      {progress && <p className="progress-text">{progress}</p>}
      {report && (
        <>
          <table className="bench-table">
            <thead>
              <tr>
                <th>{S.bench.columns.scenario}</th>
                <th>{S.bench.columns.fps}</th>
                <th>{S.bench.columns.gpu}</th>
              </tr>
            </thead>
            <tbody>
              {report.results.map((r) => (
                <tr key={r.id} className={r.pass === undefined ? '' : r.pass ? 'is-pass' : 'is-fail'}>
                  <td>
                    {r.name}
                    {r.coldMs !== undefined && (
                      <div className="subtle">{S.bench.imageColdWarm(f1(r.coldMs), f1(r.msPerFrame))}</div>
                    )}
                  </td>
                  <td>{r.fps.toFixed(0)}</td>
                  <td>{r.gpuMs !== null ? f2(r.gpuMs) : S.common.none}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="button-row">
            <Button
              onClick={() => {
                void navigator.clipboard.writeText(reportToMarkdown(report)).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
            >
              {copied ? S.common.copied : S.bench.copyMarkdown}
            </Button>
            <Button
              onClick={() =>
                void saver.save(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), {
                  name: `glyphforge-benchmark-${report.date}.json`,
                  filterName: S.fileTypes.json,
                  extensions: ['json'],
                })
              }
            >
              {isDesktop() ? S.bench.saveJson : S.bench.downloadJson}
            </Button>
          </div>
          {saver.message && <p className="hint">{saver.message}</p>}
        </>
      )}
    </Section>
  );
}

export function RightPanel() {
  return (
    <aside className="panel panel-right" aria-label={S.sections.export}>
      <ExportPanel />
      <PerformanceSection />
      <BenchmarkSection />
    </aside>
  );
}
