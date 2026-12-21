/**
 * WebGPU renderer for one output canvas (preview, export or benchmark).
 * Frame = source → prepare (compute) → rain update (compute) → cells (compute) → glyph raster
 * (render, HDR) → bloom chain (render) → composite (render to canvas).
 * Nothing is read back in the frame loop; `readCells` exists only for text export.
 */
import { buildGlyphTable, type GlyphTable } from '../../core/charsets/glyph-table';
import { resolveLook } from '../../core/look/intensity';
import type { Grid } from '../../core/layout/grid';
import { initStreams, laneGeometry, STREAMS_PER_LANE, STREAM_FLOATS } from '../../core/rain/streams';
import type { RenderSettings } from '../../core/settings/types';
import { CELL_U32, type CellSnapshot } from '../../core/text-export/plain';
import { buildGlyphAtlas, atlasKey, type GlyphAtlas } from '../../render/glyph-atlas';
import { bloomLevels, ParamsBlock, PARAMS_BYTES } from '../params';
import type { FrameInput, GpuInfo, MaskImage, Renderer, SourceFrame, StageTiming } from '../types';
import { SCENE_FORMAT, SOURCE_FORMAT, type WebGpuBackend } from './backend';
import { GpuTimer } from './timer';

const MAX_TILE_W = 96;
const MAX_TILE_H = 192;

type Canvas = HTMLCanvasElement | OffscreenCanvas;

export class WebGpuRenderer implements Renderer {
  readonly info: GpuInfo;
  private readonly device: GPUDevice;
  private readonly context: GPUCanvasContext;
  private readonly params = new ParamsBlock();
  private readonly paramsBuffer: GPUBuffer;
  private readonly timer: GpuTimer | null;

  private table: GlyphTable | null = null;
  private tableDeps: readonly unknown[] = [];
  private atlas: GlyphAtlas | null = null;
  private atlasTexture: GPUTexture | null = null;

  private sourceTexture: GPUTexture | null = null;
  private sourceKey = '';
  private uploadedImageId = -1;
  private externalImport = true;
  /** AI subject mask (1×1 white until a mask arrives). */
  private maskTexture: GPUTexture | null = null;
  private maskKey = '';
  private uploadedMaskId = -1;
  /** Consecutive importExternalTexture failures (a seeking video briefly has no frame). */
  private importFailures = 0;

  private analysis: GPUTexture | null = null;
  private cellBuffer: GPUBuffer | null = null;
  private revealBuffer: GPUBuffer | null = null;
  private gridKey = '';
  private grid: Grid | null = null;

  private streamBuffer: GPUBuffer | null = null;
  private streamKey = '';
  private resetStreams = true;
  private clearReveal = false;

  private scene: GPUTexture | null = null;
  private bloomMips: GPUTexture[] = [];
  private sceneKey = '';

  private bindGroups = new Map<string, GPUBindGroup>();
  private frameIndex = 0;
  private readonly seed = (Math.random() * 0xffffffff) >>> 0;
  private destroyed = false;

  constructor(
    private readonly backend: WebGpuBackend,
    private readonly canvas: Canvas,
    private readonly onDestroy: () => void,
  ) {
    this.info = backend.info;
    this.device = backend.device;
    const ctx = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!ctx) throw new Error('Could not create a WebGPU canvas context.');
    this.context = ctx;
    this.configureContext();
    this.paramsBuffer = this.device.createBuffer({
      label: 'params',
      size: PARAMS_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.timer = backend.info.timestamps ? new GpuTimer(this.device) : null;
  }

  get gpuTimings(): readonly StageTiming[] | null {
    return this.timer?.latest ?? null;
  }

  get glyphTable(): GlyphTable | null {
    return this.table;
  }

  resetAnimation(): void {
    this.resetStreams = true;
    this.clearReveal = true;
  }

  private configureContext(): void {
    this.context.configure({
      device: this.device,
      format: this.backend.canvasFormat,
      alphaMode: 'premultiplied',
    });
  }

  /**
   * Firefox un-configures a WebGPU OffscreenCanvas context after transferToImageBitmap();
   * getCurrentTexture() then throws. Re-configure once and retry.
   */
  private currentCanvasTexture(): GPUTexture {
    try {
      return this.context.getCurrentTexture();
    } catch {
      this.configureContext();
      return this.context.getCurrentTexture();
    }
  }

  render(input: FrameInput): void {
    if (this.destroyed || this.backend.lost) return;
    const { grid, layout, source } = input;
    const settings = resolveLook(input.settings);
    const device = this.device;
    const pipes = this.backend.pipelines;

    const table = this.ensureTable(settings);
    const atlas = this.ensureAtlas(table, settings, layout.cellW, layout.cellH);
    this.ensureGrid(grid);
    const lanes = laneGeometry(grid, settings.rain.direction);
    const rainOn = settings.rain.enabled && table.rainCount > 0;
    if (rainOn) this.ensureStreams(lanes.laneCount, lanes.laneLength, settings);
    const levels = bloomLevels(settings.bloom.radius);
    this.ensureScene(Math.max(1, Math.round(layout.frameW)), Math.max(1, Math.round(layout.frameH)), levels);

    const srcW = Math.max(1, source.width);
    const srcH = Math.max(1, source.height);
    this.params.pack({
      settings,
      grid,
      layout,
      table,
      atlas,
      srcW,
      srcH,
      time: input.time,
      dt: input.dt,
      frameIndex: this.frameIndex,
      seed: this.seed,
      laneCount: lanes.laneCount,
      laneLength: lanes.laneLength,
    });
    device.queue.writeBuffer(this.paramsBuffer, 0, this.params.buffer);

    const encoder = device.createCommandEncoder({ label: 'frame' });
    const timer = this.timer;
    timer?.beginFrame();
    if (this.clearReveal && this.revealBuffer) {
      encoder.clearBuffer(this.revealBuffer);
      this.clearReveal = false;
    }

    // 1 — source (+ AI subject mask)
    this.updateMask(input.mask ?? null);
    const prepareBindGroup = this.sourceBindGroup(source, encoder);
    if (!prepareBindGroup) return;

    // 2 — prepare: downscale + adjustments into the analysis grid
    {
      const pass = encoder.beginComputePass({ label: 'prepare', timestampWrites: timer?.pass('prepare') });
      pass.setPipeline(prepareBindGroup.pipeline);
      pass.setBindGroup(0, prepareBindGroup.group);
      pass.dispatchWorkgroups(Math.ceil((grid.cols * grid.subX) / 8), Math.ceil((grid.rows * grid.subY) / 8));
      pass.end();
    }

    // 3 — rain stream simulation
    if (rainOn && this.streamBuffer) {
      const pass = encoder.beginComputePass({ label: 'rain', timestampWrites: timer?.pass('rain') });
      pass.setPipeline(pipes.rainUpdate);
      pass.setBindGroup(
        0,
        this.bindGroup('rain', pipes.rainUpdate, () => [this.paramsBuffer, this.streamBuffer!]),
      );
      pass.dispatchWorkgroups(Math.ceil((lanes.laneCount * STREAMS_PER_LANE) / 64));
      pass.end();
    }

    // 4/5 — cells: glyph selection, color, rain blend
    {
      const pass = encoder.beginComputePass({ label: 'cells', timestampWrites: timer?.pass('cells') });
      pass.setPipeline(pipes.cells);
      pass.setBindGroup(
        0,
        this.bindGroup('cells', pipes.cells, () => [
          this.paramsBuffer,
          this.analysis!.createView(),
          this.cellBuffer!,
          this.streamBuffer ?? this.dummyStreams(),
          this.revealBuffer!,
        ]),
      );
      pass.dispatchWorkgroups(Math.ceil(grid.cols / 8), Math.ceil(grid.rows / 8));
      pass.end();
    }

    // 6 — glyph raster into the HDR scene
    {
      const pass = encoder.beginRenderPass({
        label: 'glyphs',
        colorAttachments: [
          { view: this.scene!.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        ],
        timestampWrites: timer?.pass('glyphs'),
      });
      pass.setPipeline(pipes.glyphs);
      pass.setBindGroup(
        0,
        this.bindGroup('glyphs', pipes.glyphs, () => [
          this.paramsBuffer,
          this.cellBuffer!,
          this.atlasTexture!.createView(),
          this.backend.linearSampler,
        ]),
      );
      pass.draw(3);
      pass.end();
    }

    // 7 — bloom chain
    const bloomOn = settings.bloom.enabled && settings.bloom.strength > 0;
    if (bloomOn) {
      const mips = this.bloomMips;
      const passCount = mips.length + (mips.length - 1);
      const span = timer?.multi('bloom', passCount);
      let n = 0;
      const tw = () => {
        const w = n === 0 ? span?.first : n === passCount - 1 ? span?.last : undefined;
        n++;
        return w;
      };
      this.fullscreenPass(
        encoder,
        'bloom-prefilter',
        pipes.bloomPrefilter,
        mips[0]!,
        this.scene!,
        'clear',
        tw(),
      );
      for (let i = 1; i < mips.length; i++) {
        this.fullscreenPass(
          encoder,
          `bloom-down-${i}`,
          pipes.bloomDown,
          mips[i]!,
          mips[i - 1]!,
          'clear',
          tw(),
        );
      }
      for (let i = mips.length - 2; i >= 0; i--) {
        this.fullscreenPass(encoder, `bloom-up-${i}`, pipes.bloomUp, mips[i]!, mips[i + 1]!, 'load', tw());
      }
    }

    // Composite to the canvas
    {
      const view = this.currentCanvasTexture().createView();
      const pass = encoder.beginRenderPass({
        label: 'composite',
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        timestampWrites: timer?.pass('composite'),
      });
      pass.setPipeline(pipes.composite);
      const bloomSrc = bloomOn ? this.bloomMips[0]! : this.scene!;
      pass.setBindGroup(
        0,
        this.bindGroup(`composite-${bloomOn ? 'b' : 's'}`, pipes.composite, () => [
          this.paramsBuffer,
          bloomSrc.createView(),
          this.backend.linearSampler,
          this.scene!.createView(),
        ]),
      );
      pass.draw(3);
      pass.end();
    }

    const afterSubmit = timer?.resolve(encoder) ?? null;
    device.queue.submit([encoder.finish()]);
    afterSubmit?.();
    this.frameIndex++;
  }

  finish(): Promise<void> {
    return this.device.queue.onSubmittedWorkDone();
  }

  async readCells(): Promise<CellSnapshot> {
    const grid = this.grid;
    const table = this.table;
    if (!grid || !table || !this.cellBuffer) throw new Error('Nothing rendered yet.');
    const size = grid.cols * grid.rows * CELL_U32 * 4;
    const staging = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const encoder = this.device.createCommandEncoder({ label: 'read-cells' });
    encoder.copyBufferToBuffer(this.cellBuffer, 0, staging, 0, size);
    this.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = new Uint32Array(staging.getMappedRange().slice(0));
    staging.unmap();
    staging.destroy();
    return { cols: grid.cols, rows: grid.rows, data, glyphs: table.glyphs.slice() };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.timer?.destroy();
    for (const t of [
      this.atlasTexture,
      this.sourceTexture,
      this.maskTexture,
      this.analysis,
      this.scene,
      ...this.bloomMips,
    ])
      t?.destroy();
    for (const b of [
      this.cellBuffer,
      this.revealBuffer,
      this.streamBuffer,
      this.paramsBuffer,
      this.dummyStreamBuffer,
    ])
      b?.destroy();
    try {
      this.context.unconfigure();
    } catch {
      // already gone
    }
    this.onDestroy();
  }

  // ---------------------------------------------------------------- resources

  private ensureTable(settings: RenderSettings): GlyphTable {
    const deps = [settings.characters, settings.rain.enabled, settings.rain.charset];
    if (!this.table || deps.some((d, i) => d !== this.tableDeps[i])) {
      this.table = buildGlyphTable(settings);
      this.tableDeps = deps;
    }
    return this.table;
  }

  private ensureAtlas(table: GlyphTable, settings: RenderSettings, cellW: number, cellH: number): GlyphAtlas {
    const opts = {
      fontFamily: settings.characters.fontFamily,
      fontWeight: settings.characters.fontWeight,
      tileW: Math.min(MAX_TILE_W, Math.max(2, Math.round(cellW))),
      tileH: Math.min(MAX_TILE_H, Math.max(2, Math.round(cellH))),
      maxSize: this.info.maxTextureSize,
    };
    const key = atlasKey(table.key, opts);
    if (this.atlas?.key === key && this.atlasTexture) return this.atlas;
    const atlas = buildGlyphAtlas(table.glyphs, table.key, opts);
    this.atlasTexture?.destroy();
    this.atlasTexture = this.device.createTexture({
      label: 'glyph-atlas',
      size: [atlas.width, atlas.height],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture({ source: atlas.canvas }, { texture: this.atlasTexture }, [
      atlas.width,
      atlas.height,
    ]);
    this.atlas = atlas;
    this.invalidate();
    return atlas;
  }

  private ensureGrid(grid: Grid): void {
    const key = `${grid.cols}x${grid.rows}x${grid.subX}x${grid.subY}`;
    this.grid = grid;
    if (key === this.gridKey) return;
    this.gridKey = key;
    this.analysis?.destroy();
    this.cellBuffer?.destroy();
    this.revealBuffer?.destroy();
    const cells = grid.cols * grid.rows;
    this.analysis = this.device.createTexture({
      label: 'analysis',
      size: [grid.cols * grid.subX, grid.rows * grid.subY],
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.cellBuffer = this.device.createBuffer({
      label: 'cells',
      size: cells * CELL_U32 * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    });
    this.revealBuffer = this.device.createBuffer({
      label: 'rain-reveal',
      size: cells * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.resetStreams = true;
    this.invalidate();
  }

  private ensureStreams(laneCount: number, laneLength: number, settings: RenderSettings): void {
    const key = `${laneCount}x${laneLength}x${settings.rain.direction}`;
    if (key === this.streamKey && !this.resetStreams && this.streamBuffer) return;
    const data = initStreams(laneCount, laneLength, settings.rain);
    if (!this.streamBuffer || this.streamBuffer.size !== data.byteLength) {
      this.streamBuffer?.destroy();
      this.streamBuffer = this.device.createBuffer({
        label: 'rain-streams',
        size: Math.max(16, laneCount * STREAMS_PER_LANE * STREAM_FLOATS * 4),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.invalidate();
    }
    this.device.queue.writeBuffer(this.streamBuffer, 0, data);
    this.streamKey = key;
    this.resetStreams = false;
  }

  private ensureScene(w: number, h: number, levels: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const key = `${w}x${h}x${levels}`;
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    this.scene?.destroy();
    for (const m of this.bloomMips) m.destroy();
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.scene = this.device.createTexture({ label: 'scene', size: [w, h], format: SCENE_FORMAT, usage });
    this.bloomMips = [];
    for (let i = 0; i < levels; i++) {
      const d = 2 ** (i + 1);
      this.bloomMips.push(
        this.device.createTexture({
          label: `bloom-${i}`,
          size: [Math.max(1, Math.floor(w / d)), Math.max(1, Math.floor(h / d))],
          format: SCENE_FORMAT,
          usage,
        }),
      );
    }
    this.invalidate();
  }

  private ensureSourceTexture(w: number, h: number): GPUTexture {
    const key = `${w}x${h}`;
    if (this.sourceTexture && this.sourceKey === key) return this.sourceTexture;
    this.sourceTexture?.destroy();
    this.sourceTexture = this.device.createTexture({
      label: 'source',
      size: [w, h],
      format: SOURCE_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.sourceKey = key;
    this.uploadedImageId = -1;
    this.invalidate();
    return this.sourceTexture;
  }

  /** Upload a new AI mask (GPU → GPU copy from an ImageBitmap; no CPU readback). */
  private updateMask(mask: MaskImage | null): void {
    const w = mask?.width ?? 1;
    const h = mask?.height ?? 1;
    const key = mask ? `${w}x${h}` : 'none';
    if (!this.maskTexture || this.maskKey !== key) {
      this.maskTexture?.destroy();
      this.maskTexture = this.device.createTexture({
        label: 'subject-mask',
        size: [w, h],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      this.maskKey = key;
      this.maskViewCache = null;
      this.uploadedMaskId = -1;
      this.invalidate();
      if (!mask) {
        this.device.queue.writeTexture(
          { texture: this.maskTexture },
          new Uint8Array([255, 255, 255, 255]),
          {},
          [1, 1],
        );
      }
    }
    if (mask && this.uploadedMaskId !== mask.id) {
      try {
        this.device.queue.copyExternalImageToTexture({ source: mask.image }, { texture: this.maskTexture }, [
          w,
          h,
        ]);
        this.uploadedMaskId = mask.id;
      } catch {
        // A closed bitmap (source changed mid-frame) — keep the previous mask.
      }
    }
  }

  private maskViewCache: GPUTextureView | null = null;
  private maskView(): GPUTextureView {
    this.maskViewCache ??= this.maskTexture!.createView();
    return this.maskViewCache;
  }

  private dummyStreamBuffer: GPUBuffer | null = null;
  private dummyStreams(): GPUBuffer {
    this.dummyStreamBuffer ??= this.device.createBuffer({
      label: 'rain-dummy',
      size: 16,
      usage: GPUBufferUsage.STORAGE,
    });
    return this.dummyStreamBuffer;
  }

  // ---------------------------------------------------------------- passes

  /** Returns the prepare pipeline + bind group for this frame's source (uploading/importing as needed). */
  private sourceBindGroup(
    source: SourceFrame,
    encoder: GPUCommandEncoder,
  ): { pipeline: GPUComputePipeline; group: GPUBindGroup } | null {
    const pipes = this.backend.pipelines;
    const textureGroup = (tex: GPUTexture) => ({
      pipeline: pipes.prepareTexture,
      group: this.bindGroup('prepare-texture', pipes.prepareTexture, () => [
        this.paramsBuffer,
        tex.createView(),
        this.backend.linearSampler,
        this.analysis!.createView(),
        this.maskView(),
      ]),
    });

    switch (source.kind) {
      case 'synthetic': {
        const tex = this.ensureSourceTexture(source.width, source.height);
        const pass = encoder.beginRenderPass({
          label: 'synthetic-source',
          colorAttachments: [
            { view: tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
          ],
          timestampWrites: this.timer?.pass('source'),
        });
        pass.setPipeline(pipes.synthetic);
        pass.setBindGroup(
          0,
          this.bindGroup('synthetic', pipes.synthetic, () => [this.paramsBuffer]),
        );
        pass.draw(3);
        pass.end();
        return textureGroup(tex);
      }
      case 'image': {
        const tex = this.ensureSourceTexture(source.width, source.height);
        if (this.uploadedImageId !== source.id) {
          this.device.queue.copyExternalImageToTexture({ source: source.image }, { texture: tex }, [
            source.width,
            source.height,
          ]);
          this.uploadedImageId = source.id;
        }
        return textureGroup(tex);
      }
      case 'video':
      case 'videoFrame': {
        const media = source.kind === 'video' ? source.video : source.frame;
        if (this.externalImport) {
          try {
            const external = this.device.importExternalTexture({ source: media });
            // External textures expire after the current task → bind group per frame, never cached.
            const group = this.device.createBindGroup({
              layout: pipes.prepareExternal.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: this.paramsBuffer } },
                { binding: 1, resource: external },
                { binding: 2, resource: this.backend.linearSampler },
                { binding: 3, resource: this.analysisView() },
                { binding: 4, resource: this.maskView() },
              ],
            });
            this.importFailures = 0;
            return { pipeline: pipes.prepareExternal, group };
          } catch (err) {
            // Normal for a moment while a video seeks or starts: skip this frame (the last one
            // stays visible). Only a persistent failure switches to the slower copy path.
            if (++this.importFailures < 60) return null;
            console.warn('[GLYPHFORGE] importExternalTexture keeps failing, using a GPU copy.', err);
            this.externalImport = false;
          }
        }
        const tex = this.ensureSourceTexture(source.width, source.height);
        try {
          this.device.queue.copyExternalImageToTexture({ source: media }, { texture: tex }, [
            source.width,
            source.height,
          ]);
        } catch {
          return null;
        }
        return textureGroup(tex);
      }
    }
  }

  private fullscreenPass(
    encoder: GPUCommandEncoder,
    label: string,
    pipeline: GPURenderPipeline,
    target: GPUTexture,
    src: GPUTexture,
    loadOp: GPULoadOp,
    timestampWrites: GPURenderPassTimestampWrites | undefined,
  ): void {
    const pass = encoder.beginRenderPass({
      label,
      colorAttachments: [{ view: target.createView(), loadOp, storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      ...(timestampWrites ? { timestampWrites } : {}),
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      this.bindGroup(label, pipeline, () => [
        this.paramsBuffer,
        src.createView(),
        this.backend.linearSampler,
      ]),
    );
    pass.draw(3);
    pass.end();
  }

  /** Cached bind group; entries are given in binding order 0..n. Cache is cleared when resources change. */
  private bindGroup(
    key: string,
    pipeline: GPURenderPipeline | GPUComputePipeline,
    resources: () => (GPUBuffer | GPUTextureView | GPUSampler)[],
  ): GPUBindGroup {
    const hit = this.bindGroups.get(key);
    if (hit) return hit;
    const group = this.device.createBindGroup({
      label: key,
      layout: pipeline.getBindGroupLayout(0),
      entries: resources().map((r, binding) => ({
        binding,
        resource: r instanceof GPUBuffer ? { buffer: r } : r,
      })),
    });
    this.bindGroups.set(key, group);
    return group;
  }

  private analysisViewCache: { tex: GPUTexture; view: GPUTextureView } | null = null;
  private analysisView(): GPUTextureView {
    const tex = this.analysis!;
    if (this.analysisViewCache?.tex !== tex) this.analysisViewCache = { tex, view: tex.createView() };
    return this.analysisViewCache.view;
  }

  private invalidate(): void {
    this.bindGroups.clear();
  }
}
