/**
 * Backend-neutral rendering interface. WebGPU, WebGL2 (and later CPU) implement it, so the engine,
 * benchmark and exporters never depend on a specific graphics API.
 */
import type { GlyphTable } from '../core/charsets/glyph-table';
import type { ArtLayout, Grid } from '../core/layout/grid';
import type { RenderSettings } from '../core/settings/types';
import type { CellSnapshot } from '../core/text-export/plain';

export type BackendKind = 'webgpu' | 'webgl2' | 'cpu';
export type GpuPreference = 'high-performance' | 'low-power';

export interface GpuInfo {
  backend: BackendKind;
  /** Best human-readable GPU name we can get. */
  /** Marketing name ("NVIDIA GeForce RTX 5070 Ti"), vendor only when hidden, '' when unknown. */
  gpuName: string;
  /** True when the browser hides the exact model (Firefox privacy protection). */
  nameHidden: boolean;
  vendor: string;
  architecture: string;
  description: string;
  /** GPU timestamp queries available (per-stage GPU timings). */
  timestamps: boolean;
  maxTextureSize: number;
  preference: GpuPreference;
  features: string[];
}

export type ImageLike = ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;

export type SourceFrame =
  /** Static image; `id` changes when the pixels change (triggers a re-upload). */
  | { kind: 'image'; image: ImageLike; width: number; height: number; id: number }
  /** Playing <video> (file or webcam) — imported zero-copy each frame. */
  | { kind: 'video'; video: HTMLVideoElement; width: number; height: number }
  /** Decoded WebCodecs frame (export path) — imported zero-copy. */
  | { kind: 'videoFrame'; frame: VideoFrame; width: number; height: number }
  /** GPU-generated animated test pattern of the given size. */
  | { kind: 'synthetic'; width: number; height: number };

/** AI subject mask for the current source frame (red = person confidence), GPU-backed. */
export interface MaskImage {
  image: ImageBitmap;
  width: number;
  height: number;
  /** Changes whenever the pixels change (triggers a re-upload). */
  id: number;
}

export interface FrameInput {
  source: SourceFrame;
  /** AI subject mask (subject mode "ai"); null/absent = everything counts as subject. */
  mask?: MaskImage | null;
  settings: RenderSettings;
  grid: Grid;
  layout: ArtLayout;
  /** Animation time in seconds. */
  time: number;
  /** Seconds since the previous frame. */
  dt: number;
}

export interface StageTiming {
  name: string;
  ms: number;
}

export interface Renderer {
  readonly info: GpuInfo;
  /** Encode and submit one frame. Never blocks on the GPU. */
  render(input: FrameInput): void;
  /** Resolves when all submitted GPU work has completed. */
  finish(): Promise<void>;
  /** Copy the cell buffer of the last frame to the CPU (text export only). */
  readCells(): Promise<CellSnapshot>;
  /** Latest per-stage GPU timings (arrive asynchronously), or null if unsupported. */
  readonly gpuTimings: readonly StageTiming[] | null;
  readonly glyphTable: GlyphTable | null;
  /** Re-initialise animation state (rain streams, reveal memory). */
  resetAnimation(): void;
  destroy(): void;
}

export interface GpuBackend {
  readonly info: GpuInfo;
  createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer;
  destroy(): void;
}

/** Why a GPU backend could not start (translated in the UI, see ui/backend-errors.ts). */
export type BackendFailure =
  'webgpu-missing' | 'webgpu-no-adapter' | 'webgl2-missing' | 'webgl2-no-float' | 'init-failed';

export class BackendUnavailableError extends Error {
  /**
   * @param reasons why each tried backend failed (in order)
   * @param detail technical details for the console / bug reports (not translated)
   */
  constructor(
    readonly backend: BackendKind,
    readonly reasons: BackendFailure[],
    readonly detail = '',
  ) {
    super(`${backend} unavailable: ${reasons.join(', ')}${detail ? ` (${detail})` : ''}`);
    this.name = 'BackendUnavailableError';
  }
}
