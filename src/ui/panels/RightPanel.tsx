import { useState } from 'react';
import { reportToMarkdown, runBenchmark, type BenchReport } from '../../bench/benchmark';
import { browserLabel, webviewLabel } from '../../bench/environment';
import { cellsToText } from '../../core/text-export/plain';
import { hasWebCodecs } from '../../export/capabilities';
import type { ExportCodec, ExportSource, VideoExportResult } from '../../export/video-export';
import type { BackendChoice } from '../../gpu/detect';
import type { GpuPreference } from '../../gpu/types';
import { strings } from '../../i18n';
import { useAppStore } from '../../state/app-store';
import { isDesktop } from '../../platform';
import { getSettings } from '../../state/settings-store';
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

type Res = 'r1080' | 'r2160';
const RES: Record<Res, [number, number]> = { r1080: [1920, 1080], r2160: [3840, 2160] };

function ExportSection() {
  const [res, setRes] = useState<Res>('r2160');
  const [codec, setCodec] = useState<ExportCodec>('avc');
  const [fps, setFps] = useState<'30' | '60'>('60');
  const [duration, setDuration] = useState<'5' | '10' | '20'>('10');
  const [src, setSrc] = useState<'synthetic' | 'current'>('synthetic');
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<VideoExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saver = useSaveFile();

  const run = async () => {
    const engine = getEngine();
    const backend = engine?.gpuBackend;
    if (!engine || !backend) return;
    setError(null);
    setResult(null);
    let source: ExportSource = { kind: 'synthetic', width: 3840, height: 2160 };
    const cur = engine.currentSource;
    if (src === 'current' && cur) {
      if (cur.kind === 'video' && cur.input) {
        const file = typeof cur.input === 'string' ? await (await fetch(cur.input)).blob() : cur.input;
        source = { kind: 'file', file };
      } else if (cur.kind === 'image') {
        const frame = cur.frame();
        if (frame) source = { kind: 'image', frame };
      } else if (cur.kind === 'synthetic') {
        source = { kind: 'synthetic', width: cur.width, height: cur.height };
      }
    }
    const [w, h] = RES[res];
    try {
      // Loaded on demand: the muxer library is large.
      const { exportVideo } = await import('../../export/video-export');
      const r = await engine.withLoopSuspended(() =>
        exportVideo({
          backend,
          settings: getSettings(),
          source,
          width: w,
          height: h,
          fps: Number(fps),
          durationSec: Number(duration),
          codec,
          onProgress: (done, total) => {
            if (done % 10 === 0 || done === total) setProgress(S.exportTest.progress(done, total));
          },
        }),
      );
      setResult(r);
      console.info('[GLYPHFORGE] export', { ...r, blob: undefined });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(
        msg === 'unsupported'
          ? S.exportTest.unsupported
          : msg === 'no-video-track'
            ? S.exportTest.noVideoTrack
            : S.exportTest.failed(msg),
      );
    } finally {
      setProgress(null);
    }
  };

  if (!hasWebCodecs()) {
    return (
      <Section title={S.sections.export} id="export-section">
        <p className="hint">{S.exportTest.noWebCodecs}</p>
      </Section>
    );
  }

  return (
    <Section title={S.sections.export} id="export-section">
      <Select<Res>
        label={S.exportTest.resolution}
        value={res}
        options={(['r1080', 'r2160'] as const).map((v) => ({ value: v, label: S.exportTest.resolutions[v] }))}
        onChange={setRes}
      />
      <Select<ExportCodec>
        label={S.exportTest.codec}
        value={codec}
        options={(['avc', 'vp9', 'av1'] as const).map((v) => ({ value: v, label: S.exportTest.codecs[v] }))}
        onChange={setCodec}
      />
      <Select<'30' | '60'>
        label={S.exportTest.fps}
        value={fps}
        options={[
          { value: '30', label: '30' },
          { value: '60', label: '60' },
        ]}
        onChange={setFps}
      />
      <Select<'5' | '10' | '20'>
        label={S.exportTest.duration}
        value={duration}
        options={[
          { value: '5', label: '5' },
          { value: '10', label: '10' },
          { value: '20', label: '20' },
        ]}
        onChange={setDuration}
      />
      <Select<'synthetic' | 'current'>
        label={S.exportTest.source}
        value={src}
        options={(['synthetic', 'current'] as const).map((v) => ({
          value: v,
          label: S.exportTest.sources[v],
        }))}
        onChange={setSrc}
      />
      <Button variant="primary" onClick={() => void run()} disabled={progress !== null}>
        {S.exportTest.start}
      </Button>
      {progress && <p className="progress-text">{progress}</p>}
      {error && (
        <p className="hint is-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="export-result">
          <Stat
            label={S.exportTest.speed}
            value={`${f1(result.fps)} FPS · ${S.exportTest.realtime(f2(result.realtime))}`}
          />
          <Stat label={S.exportTest.encoder} value={result.codecString} />
          <Stat
            label={S.exportTest.hardware}
            value={result.hardware ? S.exportTest.hwYes : S.exportTest.hwNo}
          />
          {!result.hardware && <p className="hint">{S.exportTest.softwareHint}</p>}
          <Stat label={S.exportTest.size} value={`${(result.bytes / 1e6).toFixed(1)} MB`} />
          <Button
            onClick={() =>
              void saver.save(result.blob, {
                name: `glyphforge-export.${result.extension}`,
                filterName: S.fileTypes[result.extension],
                extensions: [result.extension],
              })
            }
          >
            {saver.label}
          </Button>
          {saver.message && <p className="hint">{saver.message}</p>}
        </div>
      )}
    </Section>
  );
}

function TextSection() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Section title={S.sections.text}>
      <p className="hint">{S.text.hint}</p>
      <Button
        onClick={() => {
          void getEngine()
            ?.readCells()
            .then((snap) => {
              const text = cellsToText(snap);
              return navigator.clipboard.writeText(text).then(() => setMsg(S.text.copied(text.length)));
            })
            .catch((e: unknown) => setMsg(String(e)));
        }}
      >
        {S.text.copy}
      </Button>
      {msg && <p className="hint">{msg}</p>}
    </Section>
  );
}

export function RightPanel() {
  return (
    <aside className="panel panel-right" aria-label={S.sections.performance}>
      <ExportSection />
      <TextSection />
      <PerformanceSection />
      <BenchmarkSection />
    </aside>
  );
}
