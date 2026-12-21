/**
 * AI subject detection (people) with MediaPipe's Selfie Segmenter (Apache-2.0).
 *
 * - 100 % local: the model and the MediaPipe runtime are bundled with the app (Vite assets), nothing
 *   is fetched from the internet. They are loaded lazily, only when "AI" subject mode is chosen.
 * - GPU only: MediaPipe runs the model on its own WebGL2 context (GPU delegate) and paints the
 *   confidence mask into an OffscreenCanvas; `transferToImageBitmap` hands it over as a GPU-backed
 *   bitmap that the renderers copy into a texture. The mask never passes through the CPU.
 * - The mask is computed once per new source frame (image change, new video / webcam frame), not
 *   once per display frame.
 */
import type { DrawingUtils, ImageSegmenter, MPMask } from '@mediapipe/tasks-vision';
import type { RenderSettings } from '../core/settings/types';
import type { MaskImage, SourceFrame } from '../gpu/types';
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import modelPath from './selfie_segmenter.tflite?url';

export type AiMaskState = 'idle' | 'loading' | 'ready' | 'error';

type Listener = (state: AiMaskState) => void;

class AiMasker {
  state: AiMaskState = 'idle';
  error = '';
  private listeners = new Set<Listener>();
  private segmenter: ImageSegmenter | null = null;
  private drawing: DrawingUtils | null = null;
  private canvas: OffscreenCanvas | null = null;
  private loading: Promise<void> | null = null;
  /** MediaPipe's VIDEO mode needs strictly increasing timestamps. */
  private timestamp = 0;
  private nextId = 1;
  private current: MaskImage | null = null;
  /** Identity of the source frame the current mask belongs to. */
  private currentKey: unknown = null;
  private currentTime = -1;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setState(state: AiMaskState, error = ''): void {
    this.state = state;
    this.error = error;
    for (const fn of this.listeners) fn(state);
  }

  /** Load the runtime + model (once). Safe to call repeatedly. */
  load(): Promise<void> {
    if (this.loading) return this.loading;
    this.setState('loading');
    this.loading = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const canvas = new OffscreenCanvas(256, 256);
        const segmenter = await vision.ImageSegmenter.createFromOptions(
          { wasmLoaderPath, wasmBinaryPath },
          {
            baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            outputConfidenceMasks: true,
            outputCategoryMask: false,
            canvas,
          },
        );
        const gl = canvas.getContext('webgl2');
        if (!gl) throw new Error('MediaPipe did not create a WebGL2 context');
        this.canvas = canvas;
        this.segmenter = segmenter;
        this.drawing = new vision.DrawingUtils(gl);
        this.setState('ready');
      } catch (err) {
        console.error('[GLYPHFORGE] AI subject model failed to load', err);
        this.loading = null; // allow a retry
        this.setState('error', err instanceof Error ? err.message : String(err));
      }
    })();
    return this.loading;
  }

  /**
   * Mask for a source frame, or null (not loaded yet / unsupported source → everything is subject).
   * Cheap when the frame did not change: the previous mask is returned.
   */
  maskFor(frame: SourceFrame): MaskImage | null {
    if (this.state !== 'ready' || !this.segmenter) return null;
    let key: unknown;
    let time = -1;
    let media: ImageBitmap | HTMLVideoElement | VideoFrame | HTMLCanvasElement | OffscreenCanvas;
    switch (frame.kind) {
      case 'synthetic':
        return null; // generated on the GPU — nothing to analyse
      case 'image':
        if (frame.image instanceof HTMLImageElement) return null;
        key = frame.image;
        time = frame.id;
        media = frame.image;
        break;
      case 'video':
        if (frame.video.readyState < 2) return this.current;
        key = frame.video;
        time = this.presentedFrames(frame.video);
        media = frame.video;
        break;
      case 'videoFrame':
        key = frame.frame;
        time = frame.frame.timestamp;
        media = frame.frame;
        break;
    }
    if (this.current && key === this.currentKey && time === this.currentTime) return this.current;
    const mask = this.segment(media);
    if (!mask) return this.current;
    this.current?.image.close();
    this.current = mask;
    this.currentKey = key;
    this.currentTime = time;
    return mask;
  }

  private segment(media: TexImageSource | VideoFrame): MaskImage | null {
    const segmenter = this.segmenter!;
    const canvas = this.canvas!;
    const drawing = this.drawing!;
    this.timestamp = Math.max(this.timestamp + 1, Math.floor(performance.now()));
    let out: MaskImage | null = null;
    try {
      segmenter.segmentForVideo(media, this.timestamp, (result) => {
        const mask: MPMask | undefined = result.confidenceMasks?.[0];
        if (!mask) return;
        if (canvas.width !== mask.width || canvas.height !== mask.height) {
          canvas.width = mask.width;
          canvas.height = mask.height;
        }
        // Confidence 0 → black, 1 → white (GPU draw in MediaPipe's own context).
        drawing.drawConfidenceMask(mask, [0, 0, 0, 255], [255, 255, 255, 255]);
        out = {
          image: canvas.transferToImageBitmap(),
          width: mask.width,
          height: mask.height,
          id: this.nextId++,
        };
      });
    } catch (err) {
      // A MediaPipe graph error is sticky — rebuild the segmenter instead of failing every frame.
      console.warn('[GLYPHFORGE] AI subject detection failed; restarting the model', err);
      this.restart();
      return null;
    }
    return out;
  }

  private restarts = 0;
  private restart(): void {
    const old = this.segmenter;
    this.segmenter = null;
    this.drawing?.close();
    this.drawing = null;
    this.canvas = null;
    this.loading = null;
    this.timestamp = 0;
    try {
      old?.close();
    } catch {
      // already broken
    }
    if (++this.restarts > 3) {
      this.setState('error', 'The model keeps failing on this device.');
      return;
    }
    this.setState('idle');
    void this.load();
  }

  /** Counts frames actually presented by a <video> (currentTime also moves between frames). */
  private frameCounters = new WeakMap<HTMLVideoElement, { n: number }>();
  private presentedFrames(video: HTMLVideoElement): number {
    // Fallback without requestVideoFrameCallback: segment on every display frame.
    if (!('requestVideoFrameCallback' in video)) return -performance.now();
    let c = this.frameCounters.get(video);
    if (!c) {
      const counter = { n: 0 };
      c = counter;
      this.frameCounters.set(video, counter);
      const tick = () => {
        counter.n++;
        video.requestVideoFrameCallback(tick);
      };
      video.requestVideoFrameCallback(tick);
    }
    return c.n;
  }

  /** Forget the cached mask (e.g. when the source changes). */
  reset(): void {
    this.current?.image.close();
    this.current = null;
    this.currentKey = null;
    this.currentTime = -1;
  }
}

export const aiMasker = new AiMasker();

/** Mask for a frame when the settings ask for AI subject mode (starts loading the model on demand). */
export function aiMaskFor(frame: SourceFrame, settings: RenderSettings): MaskImage | null {
  if (settings.subject.mode !== 'ai') return null;
  if (aiMasker.state === 'idle') void aiMasker.load();
  return aiMasker.maskFor(frame);
}
