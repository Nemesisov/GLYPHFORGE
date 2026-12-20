/**
 * Built-in benchmark. Each scenario renders into its own fixed-size offscreen canvas as fast as the
 * GPU allows (not paced by requestAnimationFrame, so the monitor's refresh rate does not cap it),
 * then waits for the GPU to finish. GPU stage times come from timestamp queries.
 */
import { defaultSettings } from '../core/settings/defaults';
import type { RenderSettings } from '../core/settings/types';
import { frameLayout } from '../engine/frame-layout';
import type { GpuBackend, Renderer, SourceFrame, StageTiming } from '../gpu/types';
import type { SourceHandle } from '../media/sources';
import { browserLabel, osLabel } from './environment';

export const BENCH_OUT_W = 1920;
export const BENCH_OUT_H = 1080;
/** Minimum / maximum wall time per throughput scenario. */
const MIN_SCENARIO_MS = 2000;
const MAX_SCENARIO_MS = 15000;

export interface BenchResult {
  id: string;
  name: string;
  sourceLabel: string;
  columns: number;
  modeLabel: string;
  fps: number;
  msPerFrame: number;
  /** Image scenario: first (cold) conversion time, wall clock. */
  coldMs?: number;
  /** Image scenario: CPU submit + GPU time of a warm conversion. */
  processingMs?: number;
  gpuMs: number | null;
  stages: StageTiming[] | null;
  targetFps?: number;
  targetMs?: number;
  pass?: boolean;
}

export interface BenchReport {
  date: string;
  os: string;
  browser: string;
  gpu: string;
  backend: string;
  output: string;
  results: BenchResult[];
}

interface Scenario {
  id: string;
  name: string;
  sourceLabel: string;
  settings: RenderSettings;
  frame: () => SourceFrame | null;
  kind: 'throughput' | 'latency';
  /** Latency: number of runs. Throughput: minimum number of frames. */
  frames: number;
  targetFps?: number;
  targetMs?: number;
}

function settingsWith(
  columns: number,
  mode: RenderSettings['characters']['mode'],
  rain: boolean,
  bloom: boolean,
) {
  const s = defaultSettings();
  s.adjust.columns = columns;
  s.characters.mode = mode;
  s.rain.enabled = rain;
  s.bloom.enabled = bloom;
  return s;
}

function modeLabel(s: RenderSettings): string {
  const fx = [s.rain.enabled ? 'rain' : '', s.bloom.enabled ? 'glow' : ''].filter(Boolean).join(' + ');
  return `${s.characters.mode}${fx ? `, ${fx}` : ', no effects'}`;
}

/** A 1920×1080 test image drawn on a 2D canvas (photo-like gradients, shapes and text). */
async function makeTestImage(): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(1920, 1080);
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 1920, 1080);
  grad.addColorStop(0, '#101820');
  grad.addColorStop(0.5, '#c06030');
  grad.addColorStop(1, '#f0e0b0');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1920, 1080);
  for (let i = 0; i < 40; i++) {
    g.beginPath();
    g.fillStyle = `hsl(${(i * 37) % 360} 70% ${30 + (i % 5) * 12}%)`;
    g.arc((i * 211) % 1920, (i * 157) % 1080, 30 + ((i * 53) % 140), 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 160px sans-serif';
  g.fillText('GLYPHFORGE', 320, 600);
  // Same bitmap options as the real image loader (src/media/sources.ts).
  return createImageBitmap(c, { premultiplyAlpha: 'none' });
}

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

function averageStages(samples: StageTiming[][]): StageTiming[] | null {
  if (samples.length === 0) return null;
  const sums = new Map<string, number>();
  for (const sample of samples) for (const s of sample) sums.set(s.name, (sums.get(s.name) ?? 0) + s.ms);
  return [...sums].map(([name, total]) => ({ name, ms: total / samples.length }));
}

async function runThroughput(
  renderer: Renderer,
  sc: Scenario,
): Promise<Omit<BenchResult, 'id' | 'name' | 'sourceLabel' | 'columns' | 'modeLabel'>> {
  const first = sc.frame();
  if (!first) throw new Error('source not ready');
  const { grid, layout } = frameLayout(sc.settings, first.width, first.height, BENCH_OUT_W, BENCH_OUT_H);
  const dt = 1 / 60;
  let t = 0;
  const frame = () => {
    const src = sc.frame() ?? first;
    renderer.render({ source: src, settings: sc.settings, grid, layout, time: t, dt });
    t += dt;
  };
  // Warm-up: pipelines, atlas, buffers.
  for (let i = 0; i < 20; i++) frame();
  await renderer.finish();
  await nextTask();

  // Time-based: keep rendering in chunks until enough wall time has passed for a stable number.
  // Chunks grow until one takes ≥ 150 ms, so the browser's completion-callback latency (Firefox
  // polls WebGPU completion roughly every 100 ms) becomes a small share of the measurement.
  const stageSamples: StageTiming[][] = [];
  let perChunk = 30;
  let total = 0;
  const start = performance.now();
  while (total < sc.frames || performance.now() - start < MIN_SCENARIO_MS) {
    const c0 = performance.now();
    for (let i = 0; i < perChunk; i++) frame();
    total += perChunk;
    await renderer.finish();
    await nextTask(); // let timestamp readbacks resolve
    const st = renderer.gpuTimings;
    if (st && st.length) stageSamples.push([...st]);
    if (performance.now() - c0 < 150 && perChunk < 8192) perChunk *= 2;
    if (performance.now() - start > MAX_SCENARIO_MS) break;
  }
  const elapsed = performance.now() - start;
  const stages = averageStages(stageSamples);
  const gpuMs = stages ? stages.reduce((s, x) => s + x.ms, 0) : null;
  const fps = (total * 1000) / elapsed;
  return {
    fps,
    msPerFrame: elapsed / total,
    gpuMs,
    stages,
    ...(sc.targetFps !== undefined ? { targetFps: sc.targetFps, pass: fps >= sc.targetFps } : {}),
  };
}

async function runLatency(
  renderer: Renderer,
  sc: Scenario,
  image: ImageBitmap,
): Promise<Omit<BenchResult, 'id' | 'name' | 'sourceLabel' | 'columns' | 'modeLabel'>> {
  const { grid, layout } = frameLayout(sc.settings, image.width, image.height, BENCH_OUT_W, BENCH_OUT_H);
  const times: number[] = [];
  const submits: number[] = [];
  const stageSamples: StageTiming[][] = [];
  for (let i = 0; i < sc.frames; i++) {
    // New id each run → the image is uploaded again, like a freshly opened file.
    const src: SourceFrame = {
      kind: 'image',
      image,
      width: image.width,
      height: image.height,
      id: 1_000_000 + i,
    };
    const t0 = performance.now();
    renderer.render({ source: src, settings: sc.settings, grid, layout, time: 0, dt: 0 });
    submits.push(performance.now() - t0);
    await renderer.finish();
    times.push(performance.now() - t0);
    await nextTask();
    const st = renderer.gpuTimings;
    if (st && st.length) stageSamples.push([...st]);
  }
  const cold = times[0]!;
  const warm = times.slice(1);
  const warmAvg = warm.reduce((a, b) => a + b, 0) / Math.max(1, warm.length);
  const stages = averageStages(stageSamples.slice(1));
  const gpuMs = stages ? stages.reduce((s, x) => s + x.ms, 0) : null;
  const warmSubmit = submits.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, submits.length - 1);
  // Processing time = CPU submit (incl. image upload) + GPU execution. Wall time additionally
  // contains the browser's completion-notification latency.
  const processingMs = gpuMs !== null ? warmSubmit + gpuMs : null;
  const judged = processingMs ?? warmAvg;
  return {
    fps: 1000 / warmAvg,
    msPerFrame: warmAvg,
    coldMs: cold,
    ...(processingMs !== null ? { processingMs } : {}),
    gpuMs,
    stages,
    ...(sc.targetMs !== undefined
      ? { targetMs: sc.targetMs, pass: judged <= sc.targetMs && cold <= sc.targetMs * 3 }
      : {}),
  };
}

export interface BenchOptions {
  currentSource: SourceHandle | null;
  /** Display name of the GPU (see ui/gpu-label). */
  gpuLabel: string;
  onProgress?: (index: number, total: number, name: string) => void;
  /** Names for the scenarios (localized). */
  names: {
    image1080: string;
    synth1080Rain: string;
    synth4kRain: string;
    synth4kBraille: string;
    synth4kPlain: string;
    video: (name: string) => string;
    webcam: string;
  };
}

export async function runBenchmark(backend: GpuBackend, opts: BenchOptions): Promise<BenchReport> {
  const image = await makeTestImage();
  const synth = (w: number, h: number): SourceFrame => ({ kind: 'synthetic', width: w, height: h });
  const n = opts.names;
  const integrated = backend.info.preference === 'low-power';
  const liveTarget = integrated ? 30 : 60;

  const scenarios: Scenario[] = [
    {
      id: 'image1080',
      name: n.image1080,
      sourceLabel: 'Image 1920×1080',
      settings: settingsWith(200, 'ramp', false, true),
      frame: () => null,
      kind: 'latency',
      frames: 11,
      targetMs: 100,
    },
    {
      id: 'synth1080Rain',
      name: n.synth1080Rain,
      sourceLabel: 'Synthetic 1920×1080',
      settings: settingsWith(240, 'ramp', true, true),
      frame: () => synth(1920, 1080),
      kind: 'throughput',
      frames: 120,
      targetFps: liveTarget,
    },
    {
      id: 'synth4kRain',
      name: n.synth4kRain,
      sourceLabel: 'Synthetic 3840×2160',
      settings: settingsWith(240, 'ramp', true, true),
      frame: () => synth(3840, 2160),
      kind: 'throughput',
      frames: 120,
      targetFps: liveTarget,
    },
    {
      id: 'synth4kBraille',
      name: n.synth4kBraille,
      sourceLabel: 'Synthetic 3840×2160',
      settings: settingsWith(240, 'braille', false, true),
      frame: () => synth(3840, 2160),
      kind: 'throughput',
      frames: 120,
      targetFps: 30,
    },
    {
      id: 'synth4kPlain',
      name: n.synth4kPlain,
      sourceLabel: 'Synthetic 3840×2160',
      settings: settingsWith(240, 'ramp', false, false),
      frame: () => synth(3840, 2160),
      kind: 'throughput',
      frames: 120,
    },
  ];

  const cur = opts.currentSource;
  if (cur && (cur.kind === 'video' || cur.kind === 'webcam')) {
    scenarios.push({
      id: cur.kind,
      name: cur.kind === 'webcam' ? n.webcam : n.video(cur.name),
      sourceLabel: `${cur.kind === 'webcam' ? 'Webcam' : 'Video'} ${cur.width}×${cur.height}`,
      settings: settingsWith(240, 'ramp', true, true),
      frame: () => cur.frame(),
      kind: 'throughput',
      frames: 120,
      targetFps: liveTarget,
    });
  }

  const results: BenchResult[] = [];
  for (let i = 0; i < scenarios.length; i++) {
    const sc = scenarios[i]!;
    opts.onProgress?.(i + 1, scenarios.length, sc.name);
    await nextTask();
    // Fresh renderer per scenario → no state carried over (atlas, buffers, rain).
    const canvas = new OffscreenCanvas(BENCH_OUT_W, BENCH_OUT_H);
    const renderer = backend.createRenderer(canvas);
    try {
      const r =
        sc.kind === 'latency' ? await runLatency(renderer, sc, image) : await runThroughput(renderer, sc);
      results.push({
        id: sc.id,
        name: sc.name,
        sourceLabel: sc.sourceLabel,
        columns: sc.settings.adjust.columns,
        modeLabel: modeLabel(sc.settings),
        ...r,
      });
    } catch (err) {
      console.warn('[GLYPHFORGE] benchmark scenario failed', sc.id, err);
    } finally {
      renderer.destroy();
    }
  }
  image.close();

  return {
    date: new Date().toISOString().slice(0, 10),
    os: osLabel(),
    browser: browserLabel(),
    gpu: opts.gpuLabel,
    backend:
      backend.info.backend === 'webgpu' ? 'WebGPU' : backend.info.backend === 'webgl2' ? 'WebGL2' : 'CPU',
    output: `${BENCH_OUT_W}×${BENCH_OUT_H}`,
    results,
  };
}

const STAGE_SHORT: Record<string, string> = {
  source: 'src',
  prepare: 'prep',
  rain: 'rain',
  cells: 'cells',
  glyphs: 'glyphs',
  bloom: 'bloom',
  composite: 'comp',
};

/** Rows in the docs/BENCHMARKS.md table format. */
export function reportToMarkdown(report: BenchReport): string {
  return report.results
    .map((r) => {
      const stages = r.stages?.map((s) => `${STAGE_SHORT[s.name] ?? s.name} ${s.ms.toFixed(2)}`).join(', ');
      const notes = [
        `out ${report.output}`,
        r.coldMs !== undefined ? `first ${r.coldMs.toFixed(1)} ms` : '',
        r.processingMs !== undefined ? `submit+GPU ${r.processingMs.toFixed(2)} ms` : '',
        r.gpuMs !== null ? `GPU ${r.gpuMs.toFixed(2)} ms (${stages})` : 'no GPU timestamps',
        r.pass !== undefined
          ? (r.pass ? 'PASS' : 'FAIL') +
            (r.targetFps ? ` ≥${r.targetFps} FPS` : r.targetMs ? ` ≤${r.targetMs} ms` : '')
          : '',
      ]
        .filter(Boolean)
        .join('; ');
      return `| ${report.date} | ${report.os} | ${report.gpu} | ${report.browser} | ${report.backend} | ${r.sourceLabel} | ${r.columns} | ${r.modeLabel} | ${r.fps.toFixed(0)} | ${r.msPerFrame.toFixed(2)} | ${notes} |`;
    })
    .join('\n');
}
