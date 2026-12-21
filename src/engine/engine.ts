/**
 * Live preview engine: owns the backend + preview renderer, runs the requestAnimationFrame loop,
 * computes layout and publishes throttled performance stats. React never runs per frame.
 */
import type { ArtLayout, Grid } from '../core/layout/grid';
import type { RenderSettings } from '../core/settings/types';
import type { CellSnapshot } from '../core/text-export/plain';
import { createBackend, type BackendChoice } from '../gpu/detect';
import type { GpuBackend, GpuInfo, GpuPreference, Renderer, StageTiming } from '../gpu/types';
import type { SourceHandle } from '../media/sources';
import { ensureFontLoaded } from '../render/font-metrics';
import { aiMaskFor, aiMasker } from '../subject/ai-mask';
import { previewLayout } from './frame-layout';

export interface EngineStats {
  /** Displayed frames per second (capped by the monitor refresh rate). */
  fps: number;
  /** CPU time to encode + submit one frame, ms. */
  cpuMs: number;
  /** Per-stage GPU time, ms (null without timestamp queries). */
  gpu: readonly StageTiming[] | null;
  gpuTotalMs: number | null;
  grid: Grid | null;
  layout: ArtLayout | null;
  sourceW: number;
  sourceH: number;
}

const STATS_INTERVAL_MS = 250;

export class Engine {
  private backend: GpuBackend | null = null;
  private renderer: Renderer | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private source: SourceHandle | null = null;
  private rafId = 0;
  private running = false;
  private lastNow = 0;
  private animTime = 0;
  private intervals: number[] = [];
  private cpuTimes: number[] = [];
  private lastStats = 0;
  /** GPU stage samples since the last stats report (single timer samples are noisy). */
  private gpuSums = new Map<string, { total: number; count: number }>();
  private lastGpuSample: readonly StageTiming[] | null = null;
  private lastGrid: Grid | null = null;
  private lastLayout: ArtLayout | null = null;
  private viewW = 1;
  private viewH = 1;
  private dpr = 1;
  private destroyed = false;
  private initToken = 0;
  /** Cell width in CSS pixels, or null = fit to the view. */
  private zoomCellCss: number | null = null;
  /** Cell width in CSS pixels as currently displayed (for zoom steps and the zoom label). */
  displayedCellCss = 0;
  /** Cell width in CSS pixels that "Fit" would use right now. */
  fitCellCss = 0;
  /** Freeze animation time (rendering continues). */
  paused = false;
  onStats: ((stats: EngineStats) => void) | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly getSettings: () => RenderSettings,
  ) {}

  get info(): GpuInfo | null {
    return this.backend?.info ?? null;
  }

  get gpuBackend(): GpuBackend | null {
    return this.backend;
  }

  get currentSource(): SourceHandle | null {
    return this.source;
  }

  get time(): number {
    return this.animTime;
  }

  /** (Re)create the GPU backend. A canvas keeps its context type forever, so a fresh canvas is made. */
  async init(choice: BackendChoice, preference: GpuPreference): Promise<GpuInfo> {
    this.stop();
    this.renderer?.destroy();
    this.backend?.destroy();
    this.renderer = null;
    this.backend = null;
    this.canvas?.remove();
    this.canvas = null;
    const token = ++this.initToken;

    const s = this.getSettings();
    await ensureFontLoaded(s.characters.fontFamily, s.characters.fontWeight);
    const backend = await createBackend(choice, preference);
    if (this.destroyed || token !== this.initToken) {
      // A newer init() or destroy() happened while we were waiting — discard this backend.
      backend.destroy();
      throw new Error('superseded');
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    this.container.appendChild(canvas);
    this.canvas = canvas;
    this.backend = backend;
    this.renderer = backend.createRenderer(canvas);
    this.start();
    return backend.info;
  }

  setSource(source: SourceHandle | null): void {
    if (this.source && this.source !== source) this.source.dispose();
    aiMasker.reset();
    this.source = source;
    this.renderer?.resetAnimation();
  }

  /** Available stage size in CSS pixels. */
  setViewSize(cssW: number, cssH: number, dpr: number): void {
    this.dpr = dpr;
    this.viewW = Math.max(1, Math.floor(cssW * dpr));
    this.viewH = Math.max(1, Math.floor(cssH * dpr));
  }

  /** null = fit to view; otherwise cell width in CSS pixels. */
  setZoom(cellCss: number | null): void {
    // Snap to whole device pixels so the canvas is shown 1:1 (crisp glyphs) whenever possible.
    const dev = cellCss === null ? 0 : cellCss * this.dpr;
    this.zoomCellCss = cellCss === null ? null : dev >= 1 ? Math.round(dev) / this.dpr : cellCss;
  }

  get zoom(): number | null {
    return this.zoomCellCss;
  }

  resetAnimation(): void {
    this.animTime = 0;
    this.renderer?.resetAnimation();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastNow = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.tick(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Suspend the preview loop (benchmark / export use the GPU exclusively). */
  async withLoopSuspended<T>(fn: () => Promise<T>): Promise<T> {
    const wasRunning = this.running;
    this.stop();
    try {
      return await fn();
    } finally {
      if (wasRunning) this.start();
    }
  }

  readCells(): Promise<CellSnapshot> {
    if (!this.renderer) return Promise.reject(new Error('No renderer'));
    return this.renderer.readCells();
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    this.source?.dispose();
    this.source = null;
    this.renderer?.destroy();
    this.backend?.destroy();
    this.canvas?.remove();
  }

  private tick(now: number): void {
    const dtMs = now - this.lastNow;
    this.lastNow = now;
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000));
    if (!this.paused) this.animTime += dt;

    const renderer = this.renderer;
    const canvas = this.canvas;
    const frame = this.source?.frame() ?? null;
    if (renderer && canvas && frame) {
      const settings = this.getSettings();
      const fitL = previewLayout(settings, frame.width, frame.height, this.viewW, this.viewH);
      this.fitCellCss = fitL.layout.cellW / this.dpr;
      const { grid, layout } =
        this.zoomCellCss === null
          ? fitL
          : previewLayout(
              settings,
              frame.width,
              frame.height,
              this.viewW,
              this.viewH,
              this.zoomCellCss * this.dpr,
            );
      // Wanted on-screen size; differs from the canvas pixels only when the canvas had to be capped.
      const cssCell = this.zoomCellCss ?? this.fitCellCss;
      this.displayedCellCss = cssCell;
      const t0 = performance.now();
      renderer.render({
        source: frame,
        mask: aiMaskFor(frame, settings),
        settings,
        grid,
        layout,
        time: this.animTime,
        dt: this.paused ? 0 : dt,
      });
      this.cpuTimes.push(performance.now() - t0);
      const sample = renderer.gpuTimings;
      if (sample && sample !== this.lastGpuSample) {
        this.lastGpuSample = sample;
        for (const st of sample) {
          const acc = this.gpuSums.get(st.name);
          if (acc) {
            acc.total += st.ms;
            acc.count++;
          } else this.gpuSums.set(st.name, { total: st.ms, count: 1 });
        }
      }
      const cssW = `${cssCell * grid.cols}px`;
      const cssH = `${(cssCell * grid.cols * layout.frameH) / layout.frameW}px`;
      if (canvas.style.width !== cssW) canvas.style.width = cssW;
      if (canvas.style.height !== cssH) canvas.style.height = cssH;
      canvas.hidden = false;
      this.lastGrid = grid;
      this.lastLayout = layout;
    } else if (canvas && !frame) {
      canvas.hidden = true;
    }

    this.intervals.push(dtMs);
    if (this.intervals.length > 120) this.intervals.shift();
    if (this.cpuTimes.length > 120) this.cpuTimes.shift();

    if (now - this.lastStats >= STATS_INTERVAL_MS && this.onStats) {
      this.lastStats = now;
      const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
      const gpu: StageTiming[] | null = this.gpuSums.size
        ? [...this.gpuSums].map(([name, a]) => ({ name, ms: a.total / a.count }))
        : null;
      this.gpuSums.clear();
      this.onStats({
        fps: frame ? 1000 / Math.max(0.001, avg(this.intervals)) : 0,
        cpuMs: avg(this.cpuTimes),
        gpu,
        gpuTotalMs: gpu ? gpu.reduce((sum, s) => sum + s.ms, 0) : null,
        grid: this.lastGrid,
        layout: this.lastLayout,
        sourceW: this.source?.width ?? 0,
        sourceH: this.source?.height ?? 0,
      });
    }
  }
}
