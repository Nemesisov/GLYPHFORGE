/**
 * Hardware-accelerated video export: GPU render into an offscreen canvas → VideoFrame (GPU-side
 * snapshot, no CPU readback) → WebCodecs VideoEncoder (`prefer-hardware`) → mediabunny muxer.
 * A source video is decoded frame-accurately with WebCodecs (mediabunny) and imported zero-copy.
 */
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  EncodedPacket,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
  WebMOutputFormat,
} from 'mediabunny';
import type { RenderSettings } from '../core/settings/types';
import { frameLayout } from '../engine/frame-layout';
import { hasWebCodecs } from './capabilities';
import type { GpuBackend, SourceFrame } from '../gpu/types';
import { aiMaskFor } from '../subject/ai-mask';

export type ExportCodec = 'avc' | 'vp9' | 'av1';

export type ExportSource =
  | { kind: 'synthetic'; width: number; height: number }
  /** Still or animated image (`frameAt` picks the frame for a time in seconds). */
  | { kind: 'image'; frame: SourceFrame; frameAt?: (sec: number) => SourceFrame }
  | { kind: 'file'; file: Blob }
  /** A live webcam: recorded in real time for `durationSec`. */
  | { kind: 'live'; video: HTMLVideoElement };

/** Resolves when the video element shows a new frame (rVFC where available). */
function nextVideoFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => resolve());
    else requestAnimationFrame(() => resolve());
  });
}

export interface VideoExportOptions {
  backend: GpuBackend;
  settings: RenderSettings;
  source: ExportSource;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  codec: ExportCodec;
  /** Bits per second; default scales with resolution. */
  bitrate?: number;
  /** Override the automatic encoder selection (diagnostics / tests). */
  encoder?: PickedEncoder;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface VideoExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  frames: number;
  seconds: number;
  /** Encoded frames per second of wall time. */
  fps: number;
  /** Media duration / wall time. */
  realtime: number;
  codecString: string;
  hardware: boolean;
  framerateHint: boolean;
  bytes: number;
  /** Achieved average bitrate in bits per second. */
  bitrate: number;
}

const CODEC_CANDIDATES: Record<ExportCodec, string[]> = {
  // High profile, levels 5.2 / 5.1 / 5.0, then Main / Baseline fallbacks.
  avc: ['avc1.640034', 'avc1.640033', 'avc1.640032', 'avc1.4d0034', 'avc1.42e034'],
  vp9: ['vp09.00.51.08', 'vp09.00.50.08', 'vp09.00.41.08'],
  av1: ['av01.0.13M.08', 'av01.0.12M.08', 'av01.0.08M.08'],
};

export { hasWebCodecs };

export function defaultBitrate(width: number, height: number, fps: number): number {
  // ~0.08 bits per pixel per frame: 4K60 ≈ 40 Mbit/s, 1080p30 ≈ 5 Mbit/s.
  return Math.round(width * height * fps * 0.08);
}

export interface PickedEncoder {
  config: VideoEncoderConfig;
  hardware: boolean;
  /** False when the frame-rate hint had to be dropped to get a hardware encoder (see below). */
  framerateHint: boolean;
}

/**
 * Finds the best supported encoder config. Order:
 *  1. hardware with frame-rate hint
 *  2. hardware without frame-rate hint — Chrome on Windows reports Media Foundation hardware
 *     encoders (NVENC/AMF/QSV) as max 30 fps above 1080p and rejects e.g. 4K60, although the
 *     hardware handles it easily. `framerate` is only a rate-control hint, so it can be omitted;
 *     frames still carry 60 fps timestamps.
 *  3. software (no-preference).
 */
export async function pickEncoderConfig(
  codec: ExportCodec,
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<PickedEncoder | null> {
  if (!hasWebCodecs()) return null;
  const attempts = [
    { hardwareAcceleration: 'prefer-hardware', framerateHint: true },
    { hardwareAcceleration: 'prefer-hardware', framerateHint: false },
    { hardwareAcceleration: 'no-preference', framerateHint: true },
  ] as const;
  for (const a of attempts) {
    for (const codecString of CODEC_CANDIDATES[codec]) {
      const config: VideoEncoderConfig = {
        codec: codecString,
        width,
        height,
        bitrate,
        bitrateMode: 'variable',
        hardwareAcceleration: a.hardwareAcceleration,
        latencyMode: 'quality',
        ...(a.framerateHint ? { framerate: fps } : {}),
        ...(codec === 'avc' ? { avc: { format: 'avc' as const } } : {}),
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          return {
            config: support.config ?? config,
            hardware: a.hardwareAcceleration === 'prefer-hardware',
            framerateHint: a.framerateHint,
          };
        }
      } catch {
        // invalid combination → try the next one
      }
    }
  }
  return null;
}

/**
 * Snapshot of the rendered canvas as a VideoFrame (GPU-side copy, no CPU readback).
 * Direct canvas snapshot works for WebGPU and WebGL2 in Chrome; transferToImageBitmap is the
 * fallback (it fails for WebGL2 canvases in Chrome, and un-configures WebGPU canvases in Firefox).
 */
let snapshotMode: 'canvas' | 'bitmap' = 'canvas';
function canvasToFrame(canvas: OffscreenCanvas, timestamp: number, duration: number): VideoFrame {
  if (snapshotMode === 'canvas') {
    try {
      return new VideoFrame(canvas, { timestamp, duration });
    } catch {
      snapshotMode = 'bitmap';
    }
  }
  const bitmap = canvas.transferToImageBitmap();
  try {
    return new VideoFrame(bitmap, { timestamp, duration });
  } finally {
    bitmap.close();
  }
}

class ExportAborted extends Error {
  constructor() {
    super('aborted');
    this.name = 'AbortError';
  }
}

export async function exportVideo(o: VideoExportOptions): Promise<VideoExportResult> {
  const bitrate = o.bitrate ?? defaultBitrate(o.width, o.height, o.fps);
  const picked = o.encoder ?? (await pickEncoderConfig(o.codec, o.width, o.height, o.fps, bitrate));
  // Error messages 'unsupported' | 'no-video-track' | 'empty-output' are codes, translated by the UI.
  if (!picked) throw new Error('unsupported');

  const extension = o.codec === 'vp9' ? 'webm' : 'mp4';
  const target = new BufferTarget();
  const output = new Output({
    format: extension === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });
  const packetSource = new EncodedVideoPacketSource(o.codec);
  output.addVideoTrack(packetSource, { frameRate: o.fps });
  await output.start();

  let failure: unknown = null;
  let muxChain: Promise<void> = Promise.resolve();
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      muxChain = muxChain.then(() => packetSource.add(packet, meta));
    },
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(picked.config);

  const canvas = new OffscreenCanvas(o.width, o.height);
  const renderer = o.backend.createRenderer(canvas);
  const frameDurUs = Math.round(1e6 / o.fps);
  const keyEvery = Math.max(1, Math.round(o.fps * 2));
  let frames = 0;
  let mediaSeconds: number;

  const waitForQueue = async () => {
    while (encoder.encodeQueueSize > 8) {
      await new Promise<void>((resolve) =>
        encoder.addEventListener('dequeue', () => resolve(), { once: true }),
      );
    }
  };

  const encodeFrame = async (source: SourceFrame, timeSec: number, total: number) => {
    if (o.signal?.aborted) throw new ExportAborted();
    if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
    const { grid, layout } = frameLayout(o.settings, source.width, source.height, o.width, o.height);
    renderer.render({
      source,
      mask: aiMaskFor(source, o.settings),
      settings: o.settings,
      grid,
      layout,
      time: timeSec,
      dt: 1 / o.fps,
    });
    const vf = canvasToFrame(canvas, Math.round(timeSec * 1e6), frameDurUs);
    encoder.encode(vf, { keyFrame: frames % keyEvery === 0 });
    vf.close();
    frames++;
    o.onProgress?.(frames, total);
    await waitForQueue();
  };

  const start = performance.now();
  let input: Input | null = null;
  try {
    if (o.source.kind === 'file') {
      input = new Input({ source: new BlobSource(o.source.file), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('no-video-track');
      const sink = new VideoSampleSink(track);
      const duration = Math.min(o.durationSec, await track.computeDuration());
      const total = Math.max(1, Math.round(duration * o.fps));
      const t0 = await track.getFirstTimestamp();
      for await (const sample of sink.samples(t0, t0 + duration)) {
        const vf = sample.toVideoFrame();
        try {
          await encodeFrame(
            { kind: 'videoFrame', frame: vf, width: vf.displayWidth, height: vf.displayHeight },
            sample.timestamp - t0,
            total,
          );
        } finally {
          vf.close();
          sample.close();
        }
      }
      mediaSeconds = duration;
    } else if (o.source.kind === 'live') {
      const video = o.source.video;
      const total = Math.max(1, Math.round(o.durationSec * o.fps));
      const minGap = 0.5 / o.fps;
      const t0 = performance.now();
      let last = -Infinity;
      for (;;) {
        if (o.signal?.aborted) throw new ExportAborted();
        await nextVideoFrame(video);
        const t = (performance.now() - t0) / 1000;
        if (t >= o.durationSec) break;
        if (t - last < minGap) continue; // camera faster than the chosen frame rate
        last = t;
        const vf = new VideoFrame(video, { timestamp: Math.round(t * 1e6) });
        try {
          await encodeFrame(
            { kind: 'videoFrame', frame: vf, width: vf.displayWidth, height: vf.displayHeight },
            t,
            total,
          );
        } finally {
          vf.close();
        }
      }
      mediaSeconds = o.durationSec;
    } else {
      const total = Math.max(1, Math.round(o.durationSec * o.fps));
      const source: SourceFrame =
        o.source.kind === 'synthetic'
          ? { kind: 'synthetic', width: o.source.width, height: o.source.height }
          : o.source.frame;
      const frameAt = o.source.kind === 'image' ? o.source.frameAt : undefined;
      for (let i = 0; i < total; i++)
        await encodeFrame(frameAt ? frameAt(i / o.fps) : source, i / o.fps, total);
      mediaSeconds = total / o.fps;
    }
    await encoder.flush();
    await muxChain;
    await output.finalize();
  } catch (err) {
    try {
      await output.cancel();
    } catch {
      // ignore
    }
    throw err;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    renderer.destroy();
    input?.dispose();
  }

  const seconds = (performance.now() - start) / 1000;
  const buffer = target.buffer;
  if (!buffer) throw new Error('empty-output');
  const blob = new Blob([buffer], { type: extension === 'webm' ? 'video/webm' : 'video/mp4' });
  return {
    blob,
    extension,
    frames,
    seconds,
    fps: frames / seconds,
    realtime: mediaSeconds / seconds,
    codecString: picked.config.codec,
    hardware: picked.hardware,
    framerateHint: picked.framerateHint,
    bytes: blob.size,
    bitrate: (blob.size * 8) / Math.max(0.001, mediaSeconds),
  };
}
