/**
 * WebGL2 renderer for one canvas. Mirrors the WebGPU renderer pass for pass.
 */
import commonGlsl from '../shaders/common.glsl?raw';
import vertGlsl from '../shaders/fullscreen.vert.glsl?raw';
import syntheticGlsl from '../shaders/synthetic.glsl?raw';
import prepareGlsl from '../shaders/prepare.glsl?raw';
import rainUpdateGlsl from '../shaders/rain-update.glsl?raw';
import cellsGlsl from '../shaders/cells.glsl?raw';
import glyphsGlsl from '../shaders/glyphs.glsl?raw';
import bloomGlsl from '../shaders/bloom.glsl?raw';
import { buildGlyphTable, type GlyphTable } from '../../core/charsets/glyph-table';
import { resolveLook } from '../../core/look/intensity';
import type { Grid } from '../../core/layout/grid';
import { initStreams, laneGeometry, STREAMS_PER_LANE } from '../../core/rain/streams';
import type { RenderSettings } from '../../core/settings/types';
import { CELL_U32, type CellSnapshot } from '../../core/text-export/plain';
import { atlasKey, buildGlyphAtlas, type GlyphAtlas } from '../../render/glyph-atlas';
import { bloomLevels, ParamsBlock } from '../params';
import type { FrameInput, GpuInfo, MaskImage, Renderer, SourceFrame, StageTiming } from '../types';
import { GL_CONTEXT_ATTRIBUTES } from './backend';
import {
  createFramebuffer,
  createProgram,
  createTexture,
  GlTimer,
  texFormats,
  type GlProgram,
} from './gl-utils';

const MAX_TILE_W = 96;
const MAX_TILE_H = 192;

type Canvas = HTMLCanvasElement | OffscreenCanvas;

interface Programs {
  synthetic: GlProgram;
  prepare: GlProgram;
  rain: GlProgram;
  cells: GlProgram;
  glyphs: GlProgram;
  prefilter: GlProgram;
  down: GlProgram;
  up: GlProgram;
  composite: GlProgram;
}

export class WebGl2Renderer implements Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly fmt: ReturnType<typeof texFormats>;
  private readonly programs: Programs;
  private readonly ubo: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly params = new ParamsBlock();
  private readonly timer: GlTimer | null;
  private lost = false;

  private table: GlyphTable | null = null;
  private tableDeps: readonly unknown[] = [];
  private atlas: GlyphAtlas | null = null;
  private atlasTex: WebGLTexture | null = null;

  private srcTex: WebGLTexture | null = null;
  private srcFbo: WebGLFramebuffer | null = null;
  private srcKey = '';
  private uploadedImageId = -1;
  /** AI subject mask (1×1 white until a mask arrives). */
  private maskTex: WebGLTexture | null = null;
  private maskKey = '';
  private uploadedMaskId = -1;

  private grid: Grid | null = null;
  private gridKey = '';
  private analysisTex: WebGLTexture | null = null;
  private analysisFbo: WebGLFramebuffer | null = null;
  private cellTex: WebGLTexture | null = null;
  private revealTex: WebGLTexture[] = [];
  private cellFbo: WebGLFramebuffer[] = [];
  private revealIdx = 0;
  private clearReveal = false;

  private streamTex: WebGLTexture[] = [];
  private streamFbo: WebGLFramebuffer[] = [];
  private streamIdx = 0;
  private streamKey = '';
  private resetStreams = true;
  private streamWidth = 1;
  private dummyTex: WebGLTexture;

  private sceneTex: WebGLTexture | null = null;
  private sceneFbo: WebGLFramebuffer | null = null;
  private readonly finishPixel = new Uint8Array(4);
  private mips: { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }[] = [];
  private sceneKey = '';

  private frameIndex = 0;
  private readonly seed = (Math.random() * 0xffffffff) >>> 0;
  private destroyed = false;

  constructor(
    readonly info: GpuInfo,
    private readonly canvas: Canvas,
    private readonly onDestroy: () => void,
  ) {
    const gl = canvas.getContext(
      'webgl2',
      GL_CONTEXT_ATTRIBUTES(info.preference),
    ) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('Could not create a WebGL2 context.');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float missing.');
    this.gl = gl;
    this.fmt = texFormats(gl);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      // destroy() releases the context on purpose — only a real loss (driver reset, GPU switch) is an error.
      if (!this.destroyed) console.error('[GLYPHFORGE][WebGL2] context lost');
    });

    const p = (label: string, body: string, defines: string[] = []) =>
      createProgram(gl, label, vertGlsl, body, commonGlsl, defines);
    this.programs = {
      synthetic: p('synthetic', syntheticGlsl),
      prepare: p('prepare', prepareGlsl),
      rain: p('rain-update', rainUpdateGlsl),
      cells: p('cells', cellsGlsl),
      glyphs: p('glyphs', glyphsGlsl),
      prefilter: p('bloom-prefilter', bloomGlsl, ['PREFILTER']),
      down: p('bloom-down', bloomGlsl, ['DOWN']),
      up: p('bloom-up', bloomGlsl, ['UP']),
      composite: p('composite', bloomGlsl, ['COMPOSITE']),
    };
    const ubo = gl.createBuffer();
    const vao = gl.createVertexArray();
    if (!ubo || !vao) throw new Error('WebGL2 allocation failed');
    this.ubo = ubo;
    this.vao = vao;
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.params.buffer.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    this.dummyTex = createTexture(gl, 1, 1, this.fmt.rgba32f, new Float32Array([0, 1, 1, 1]));
    this.timer = info.timestamps ? GlTimer.create(gl) : null;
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

  render(input: FrameInput): void {
    if (this.destroyed || this.lost) return;
    const gl = this.gl;
    const { grid, layout, source } = input;
    const settings = resolveLook(input.settings);
    const P = this.programs;

    const table = this.ensureTable(settings);
    const atlas = this.ensureAtlas(table, settings, layout.cellW, layout.cellH);
    this.ensureGrid(grid);
    const lanes = laneGeometry(grid, settings.rain.direction);
    const rainOn = settings.rain.enabled && table.rainCount > 0;
    if (rainOn) this.ensureStreams(lanes.laneCount, lanes.laneLength, settings);
    const frameW = Math.max(1, Math.round(layout.frameW));
    const frameH = Math.max(1, Math.round(layout.frameH));
    this.ensureScene(frameW, frameH, bloomLevels(settings.bloom.radius));

    this.params.pack({
      settings,
      grid,
      layout,
      table,
      atlas,
      srcW: Math.max(1, source.width),
      srcH: Math.max(1, source.height),
      time: input.time,
      dt: input.dt,
      frameIndex: this.frameIndex,
      seed: this.seed,
      laneCount: lanes.laneCount,
      laneLength: lanes.laneLength,
    });
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.params.buffer);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    if (this.clearReveal) {
      for (const fbo of this.cellFbo) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
      }
      this.clearReveal = false;
    }

    // 1 — source (+ AI subject mask)
    if (!this.updateSource(source)) return;
    this.updateMask(input.mask ?? null);

    // 2 — prepare
    this.timer?.begin('prepare');
    this.draw(P.prepare, this.analysisFbo, grid.cols * grid.subX, grid.rows * grid.subY, [
      ['srcTex', this.srcTex!],
      ['maskTex', this.maskTex!],
    ]);
    this.timer?.end();

    // 3 — rain
    let streamsTex = this.dummyTex;
    if (rainOn && this.streamTex.length === 2) {
      const next = 1 - this.streamIdx;
      this.timer?.begin('rain');
      this.draw(P.rain, this.streamFbo[next]!, this.streamWidth, 1, [
        ['prevStreams', this.streamTex[this.streamIdx]!],
      ]);
      this.timer?.end();
      this.streamIdx = next;
      streamsTex = this.streamTex[next]!;
    }

    // 4/5 — cells (+ reveal ping-pong)
    {
      const next = 1 - this.revealIdx;
      this.timer?.begin('cells');
      this.draw(P.cells, this.cellFbo[next]!, grid.cols, grid.rows, [
        ['analysis', this.analysisTex!],
        ['streams', streamsTex],
        ['prevReveal', this.revealTex[this.revealIdx]!],
      ]);
      this.timer?.end();
      this.revealIdx = next;
    }

    // 6 — glyphs
    this.timer?.begin('glyphs');
    this.draw(P.glyphs, this.sceneFbo, frameW, frameH, [
      ['cells', this.cellTex!],
      ['atlasTex', this.atlasTex!],
    ]);
    this.timer?.end();

    // 7 — bloom
    const bloomOn = settings.bloom.enabled && settings.bloom.strength > 0;
    if (bloomOn) {
      this.timer?.begin('bloom');
      const m = this.mips;
      this.draw(P.prefilter, m[0]!.fbo, m[0]!.w, m[0]!.h, [['srcTex', this.sceneTex!]]);
      for (let i = 1; i < m.length; i++)
        this.draw(P.down, m[i]!.fbo, m[i]!.w, m[i]!.h, [['srcTex', m[i - 1]!.tex]]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = m.length - 2; i >= 0; i--)
        this.draw(P.up, m[i]!.fbo, m[i]!.w, m[i]!.h, [['srcTex', m[i + 1]!.tex]]);
      gl.disable(gl.BLEND);
      this.timer?.end();
    }

    // composite → canvas
    this.timer?.begin('composite');
    this.draw(P.composite, null, frameW, frameH, [
      ['srcTex', bloomOn ? this.mips[0]!.tex : this.sceneTex!],
      ['sceneTex', this.sceneTex!],
    ]);
    this.timer?.end();
    this.timer?.endFrame();
    gl.flush();
    this.frameIndex++;
  }

  /**
   * Waits until the GPU has executed everything submitted so far. Uses a blocking 1-pixel
   * readPixels: Chrome only refreshes fence status (clientWaitSync) lazily, which added ~200 ms per
   * wait in measurements. Only used by benchmark/export — never in the live preview loop.
   */
  finish(): Promise<void> {
    if (this.destroyed || this.lost) return Promise.resolve();
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.finishPixel);
    return Promise.resolve();
  }

  async readCells(): Promise<CellSnapshot> {
    const gl = this.gl;
    const grid = this.grid;
    const table = this.table;
    if (!grid || !table || !this.cellTex) throw new Error('Nothing rendered yet.');
    const data = new Uint32Array(grid.cols * grid.rows * CELL_U32);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellFbo[this.revealIdx]!);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, grid.cols, grid.rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, data);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { cols: grid.cols, rows: grid.rows, data, glyphs: table.glyphs.slice() };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.onDestroy();
  }

  // ---------------------------------------------------------------- helpers

  private draw(
    prog: GlProgram,
    fbo: WebGLFramebuffer | null,
    w: number,
    h: number,
    textures: [string, WebGLTexture][],
  ): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.program);
    textures.forEach(([name, tex], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.uniform(name), unit);
    });
    const target = prog.uniform('targetSize');
    if (target) gl.uniform2f(target, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private updateSource(source: SourceFrame): boolean {
    const gl = this.gl;
    const w = Math.max(1, source.width);
    const h = Math.max(1, source.height);
    const key = `${w}x${h}`;
    if (key !== this.srcKey || !this.srcTex) {
      if (this.srcTex) gl.deleteTexture(this.srcTex);
      if (this.srcFbo) gl.deleteFramebuffer(this.srcFbo);
      this.srcTex = createTexture(gl, w, h, this.fmt.rgba8);
      this.srcFbo = createFramebuffer(gl, [this.srcTex]);
      this.srcKey = key;
      this.uploadedImageId = -1;
    }
    switch (source.kind) {
      case 'synthetic':
        this.timer?.begin('source');
        this.draw(this.programs.synthetic, this.srcFbo, w, h, []);
        this.timer?.end();
        return true;
      case 'image':
        if (this.uploadedImageId === source.id) return true;
        this.upload(source.image, w, h);
        this.uploadedImageId = source.id;
        return true;
      case 'video':
        return this.upload(source.video, w, h);
      case 'videoFrame':
        return this.upload(source.frame, w, h);
    }
  }

  /** Upload a new AI mask (ImageBitmap → texture, a GPU copy in Chromium). */
  private updateMask(mask: MaskImage | null): void {
    const gl = this.gl;
    const w = mask?.width ?? 1;
    const h = mask?.height ?? 1;
    const key = mask ? `${w}x${h}` : 'none';
    if (!this.maskTex || this.maskKey !== key) {
      if (this.maskTex) gl.deleteTexture(this.maskTex);
      this.maskTex = createTexture(
        gl,
        w,
        h,
        this.fmt.rgba8,
        mask ? null : new Uint8Array([255, 255, 255, 255]),
      );
      this.maskKey = key;
      this.uploadedMaskId = -1;
    }
    if (mask && this.uploadedMaskId !== mask.id) {
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, mask.image);
        this.uploadedMaskId = mask.id;
      } catch {
        // A closed bitmap (source changed mid-frame) — keep the previous mask.
      }
    }
  }

  private upload(media: TexImageSource, w: number, h: number): boolean {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, media);
      return true;
    } catch (err) {
      console.warn('[GLYPHFORGE][WebGL2] source upload failed', err);
      return false;
    }
  }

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
    if (this.atlas?.key === key && this.atlasTex) return this.atlas;
    const gl = this.gl;
    const atlas = buildGlyphAtlas(table.glyphs, table.key, opts);
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    const tex = gl.createTexture();
    if (!tex) throw new Error('Could not create atlas texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    this.atlasTex = tex;
    this.atlas = atlas;
    return atlas;
  }

  private ensureGrid(grid: Grid): void {
    const gl = this.gl;
    this.grid = grid;
    const key = `${grid.cols}x${grid.rows}x${grid.subX}x${grid.subY}`;
    if (key === this.gridKey) return;
    this.gridKey = key;
    for (const t of [this.analysisTex, this.cellTex, ...this.revealTex]) if (t) gl.deleteTexture(t);
    for (const f of [this.analysisFbo, ...this.cellFbo]) if (f) gl.deleteFramebuffer(f);
    this.analysisTex = createTexture(gl, grid.cols * grid.subX, grid.rows * grid.subY, this.fmt.rgba16f);
    // texelFetch only — no filtering on the analysis grid.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.analysisFbo = createFramebuffer(gl, [this.analysisTex]);
    this.cellTex = createTexture(gl, grid.cols, grid.rows, this.fmt.rgba32ui);
    const zeros = new Float32Array(grid.cols * grid.rows);
    this.revealTex = [
      createTexture(gl, grid.cols, grid.rows, this.fmt.r32f, zeros),
      createTexture(gl, grid.cols, grid.rows, this.fmt.r32f, zeros),
    ];
    // cellFbo[i] writes the cells + reveal[i] (and reads reveal[1 - i]).
    this.cellFbo = [
      createFramebuffer(gl, [this.cellTex, this.revealTex[0]!]),
      createFramebuffer(gl, [this.cellTex, this.revealTex[1]!]),
    ];
    this.revealIdx = 0;
    this.resetStreams = true;
  }

  private ensureStreams(laneCount: number, laneLength: number, settings: RenderSettings): void {
    const key = `${laneCount}x${laneLength}x${settings.rain.direction}`;
    if (key === this.streamKey && !this.resetStreams && this.streamTex.length === 2) return;
    const gl = this.gl;
    for (const t of this.streamTex) gl.deleteTexture(t);
    for (const f of this.streamFbo) gl.deleteFramebuffer(f);
    const data = initStreams(laneCount, laneLength, settings.rain);
    this.streamWidth = laneCount * STREAMS_PER_LANE;
    this.streamTex = [
      createTexture(gl, this.streamWidth, 1, this.fmt.rgba32f, data),
      createTexture(gl, this.streamWidth, 1, this.fmt.rgba32f, data),
    ];
    this.streamFbo = this.streamTex.map((t) => createFramebuffer(gl, [t]));
    this.streamIdx = 0;
    this.streamKey = key;
    this.resetStreams = false;
  }

  private ensureScene(w: number, h: number, levels: number): void {
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const key = `${w}x${h}x${levels}`;
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    const gl = this.gl;
    if (this.sceneTex) gl.deleteTexture(this.sceneTex);
    if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
    for (const m of this.mips) {
      gl.deleteTexture(m.tex);
      gl.deleteFramebuffer(m.fbo);
    }
    this.sceneTex = createTexture(gl, w, h, this.fmt.rgba16f);
    this.sceneFbo = createFramebuffer(gl, [this.sceneTex]);
    this.mips = [];
    for (let i = 0; i < levels; i++) {
      const d = 2 ** (i + 1);
      const mw = Math.max(1, Math.floor(w / d));
      const mh = Math.max(1, Math.floor(h / d));
      const tex = createTexture(gl, mw, mh, this.fmt.rgba16f);
      this.mips.push({ tex, fbo: createFramebuffer(gl, [tex]), w: mw, h: mh });
    }
  }
}
