/**
 * Per-frame uniform block shared by all passes, packed identically for WebGPU (WGSL `Params`)
 * and WebGL2 (GLSL std140 `Params` block). Every member is a 16-byte vec4 so both layouts match.
 * Keep in sync with `shaders/common.wgsl` and `shaders/common.glsl`.
 */
import type { GlyphTable } from '../core/charsets/glyph-table';
import { FLOW_DIRECTION_ID, FLOW_WAVE_ID, flowPhase } from '../core/look/flow';
import { densityBias } from '../core/look/intensity';
import { hexToRgb } from '../core/color/hex';
import type { ArtLayout, Grid } from '../core/layout/grid';
import { STREAMS_PER_LANE } from '../core/rain/streams';
import type { RenderSettings } from '../core/settings/types';

export const PARAM_VEC4S = 27;
export const PARAMS_BYTES = PARAM_VEC4S * 16;

export const GLYPH_MODE_ID = { ramp: 0, braille: 1, halfBlocks: 2 } as const;
export const COLOR_MODE_ID = { mono: 0, original: 1, gradient: 2 } as const;
export const SUBJECT_MODE_ID = { off: 0, luma: 1, color: 2, alpha: 3, ai: 4 } as const;
export const SUBJECT_BG_ID = { empty: 0, dimmed: 1 } as const;
export const RAIN_DIRECTION_ID = { down: 0, up: 1, left: 2, right: 3 } as const;

export const FLAG_INVERT = 1;
export const FLAG_RAIN = 2;
export const FLAG_BLOOM = 4;
export const FLAG_DITHER = 8;
export const FLAG_TRANSPARENT = 16;

/** Seconds for a cell lit by a passing rain head to fade back to the settle level. */
export const RAIN_REVEAL_DECAY = 1.2;

export interface AtlasMetrics {
  /** Glyph tiles per atlas row. */
  cols: number;
  /** Inner tile size (= rasterized cell size) in atlas pixels. */
  tileW: number;
  tileH: number;
  /** Gutter around every tile, in pixels. */
  pad: number;
  width: number;
  height: number;
}

export interface ParamsInput {
  settings: RenderSettings;
  grid: Grid;
  layout: ArtLayout;
  table: GlyphTable;
  atlas: AtlasMetrics;
  srcW: number;
  srcH: number;
  time: number;
  dt: number;
  frameIndex: number;
  seed: number;
  laneCount: number;
  laneLength: number;
}

export function bloomLevels(radius: number): number {
  return 2 + Math.round(Math.min(1, Math.max(0, radius)) * 4);
}

export class ParamsBlock {
  readonly buffer = new ArrayBuffer(PARAMS_BYTES);
  private readonly f = new Float32Array(this.buffer);
  private readonly u = new Uint32Array(this.buffer);

  private setU(slot: number, a: number, b: number, c: number, d: number) {
    const o = slot * 4;
    this.u[o] = a >>> 0;
    this.u[o + 1] = b >>> 0;
    this.u[o + 2] = c >>> 0;
    this.u[o + 3] = d >>> 0;
  }

  private setF(slot: number, a: number, b: number, c: number, d: number) {
    const o = slot * 4;
    this.f[o] = a;
    this.f[o + 1] = b;
    this.f[o + 2] = c;
    this.f[o + 3] = d;
  }

  private setColor(slot: number, hex: string) {
    const [r, g, b] = hexToRgb(hex);
    this.setF(slot, r, g, b, 1);
  }

  pack(p: ParamsInput): ArrayBuffer {
    const { settings: s, grid, layout, table, atlas } = p;
    const flags =
      (s.characters.invert ? FLAG_INVERT : 0) |
      (s.rain.enabled && table.rainCount > 0 ? FLAG_RAIN : 0) |
      (s.bloom.enabled ? FLAG_BLOOM : 0) |
      (s.adjust.dither ? FLAG_DITHER : 0) |
      (s.color.transparent ? FLAG_TRANSPARENT : 0);

    this.setU(0, grid.cols, grid.rows, grid.subX, grid.subY);
    this.setU(1, table.rampStart, table.rampCount, table.rainStart, table.rainCount);
    this.setU(2, Math.max(0, table.brailleStart), Math.max(0, table.halfStart), atlas.cols, flags);
    this.setU(
      3,
      GLYPH_MODE_ID[s.characters.mode],
      COLOR_MODE_ID[s.color.mode],
      RAIN_DIRECTION_ID[s.rain.direction],
      STREAMS_PER_LANE,
    );
    this.setF(4, p.srcW, p.srcH, 1 / Math.max(1, p.srcW), 1 / Math.max(1, p.srcH));
    this.setF(5, layout.offsetX, layout.offsetY, layout.cellW, layout.cellH);
    this.setF(6, layout.frameW, layout.frameH, 1 / layout.frameW, 1 / layout.frameH);
    const pitchU = (atlas.tileW + 2 * atlas.pad) / atlas.width;
    const pitchV = (atlas.tileH + 2 * atlas.pad) / atlas.height;
    this.setF(7, pitchU, pitchV, atlas.tileW / atlas.width, atlas.tileH / atlas.height);
    this.setF(8, atlas.pad / atlas.width, atlas.pad / atlas.height, atlas.width, atlas.height);
    const a = s.adjust;
    this.setF(9, a.brightness, a.contrast, a.gamma, a.saturation);
    this.setF(10, a.exposure, a.threshold, p.time, p.dt);
    this.setColor(11, s.color.foreground);
    this.setColor(12, s.color.background);
    const r = s.rain;
    this.setF(13, r.speed, r.density, r.trailLength, r.mutationRate);
    this.setF(14, r.settle, 1 - r.settle, RAIN_REVEAL_DECAY, r.headBrightness);
    this.setColor(15, r.headColor);
    this.setColor(16, r.trailColor);
    const b = s.bloom;
    this.setF(17, b.strength, b.threshold, Math.max(0.05, b.threshold * 0.5), 1 + b.radius * 1.5);
    this.setU(18, p.frameIndex, p.seed, p.laneCount, p.laneLength);
    this.setColor(19, s.color.shadow);
    this.setColor(20, s.color.midtone);
    this.setColor(21, s.color.highlight);
    const fl = s.flow;
    const flowOn = fl.enabled && s.color.mode === 'gradient';
    this.setF(22, densityBias(a.intensity), flowOn ? fl.amount : 0, flowPhase(fl, p.time), fl.scale);
    this.setF(23, FLOW_DIRECTION_ID[fl.direction], FLOW_WAVE_ID[fl.wave], 0, 0);
    const sj = s.subject;
    this.setF(
      24,
      SUBJECT_MODE_ID[sj.mode],
      sj.mode === 'color' ? sj.tolerance : sj.mode === 'ai' ? sj.confidence : sj.threshold,
      Math.max(0.001, sj.softness),
      sj.invert ? 1 : 0,
    );
    const [kr, kg, kb] = hexToRgb(sj.keyColor);
    this.setF(25, kr, kg, kb, sj.dim);
    this.setU(26, table.blankIndex, SUBJECT_BG_ID[sj.background], 0, 0);
    return this.buffer;
  }
}
