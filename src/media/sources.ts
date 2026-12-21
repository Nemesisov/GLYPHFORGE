/**
 * Frame sources for the live preview: images (native formats plus SVG / TIFF / PSD and animated
 * GIF / WebP / APNG via ./decoders), video files, webcam and the GPU synthetic pattern.
 */
import type { SourceFrame } from '../gpu/types';
import {
  decodeAnimation,
  decodePsd,
  decodeSvg,
  decodeTiff,
  imageFormat,
  type AnimatedFrames,
} from './decoders';

export type SourceKind = 'image' | 'video' | 'webcam' | 'synthetic';

export interface SourceHandle {
  kind: SourceKind;
  /** Display name (file name, camera label, "Synthetic 3840×2160"). */
  name: string;
  /** Natural size of the source. */
  width: number;
  height: number;
  /** Current frame, or null while a video is not ready yet. */
  frame(): SourceFrame | null;
  /** Present for video/webcam. */
  video?: HTMLVideoElement;
  /** Original input of a video file (for frame-accurate export decoding). */
  input?: Blob | string;
  /** Animated images: the frame shown at `sec` seconds (export renders on its own clock). */
  frameAt?(sec: number): SourceFrame;
  /** Animated images: length of one loop in seconds. */
  loopSeconds?: number;
  dispose(): void;
}

let imageIds = 0;

export class SourceError extends Error {
  constructor(
    readonly code:
      'unsupported' | 'decode' | 'camera-denied' | 'camera-missing' | 'camera-failed' | 'network',
    message: string,
  ) {
    super(message);
    this.name = 'SourceError';
  }
}

/** Decode an image (file, blob or same-origin URL) into an ImageBitmap, honouring EXIF orientation. */
export async function loadImageSource(
  input: Blob | string,
  name: string,
  maxSize = 16384,
): Promise<SourceHandle> {
  let blob: Blob;
  if (typeof input === 'string') {
    const res = await fetch(input).catch(() => {
      throw new SourceError('network', input);
    });
    if (!res.ok) throw new SourceError('network', `${input} (${res.status})`);
    blob = await res.blob();
  } else {
    blob = input;
  }
  const format = imageFormat({ name, type: blob.type });
  if (format === 'native' && ANIMATABLE.includes(blob.type)) {
    const anim = await decodeAnimation(blob).catch(() => null);
    if (anim) return animatedHandle(anim, name);
  }
  let bitmap: ImageBitmap;
  try {
    bitmap =
      format === 'svg'
        ? await decodeSvg(blob)
        : format === 'tiff'
          ? await decodeTiff(blob)
          : format === 'psd'
            ? await decodePsd(blob)
            : await createImageBitmap(blob, { imageOrientation: 'from-image', premultiplyAlpha: 'none' });
  } catch (err) {
    console.warn('[GLYPHFORGE] image decode failed', err);
    throw new SourceError('decode', name);
  }
  if (bitmap.width > maxSize || bitmap.height > maxSize) {
    const scale = maxSize / Math.max(bitmap.width, bitmap.height);
    const resized = await createImageBitmap(bitmap, {
      resizeWidth: Math.floor(bitmap.width * scale),
      resizeHeight: Math.floor(bitmap.height * scale),
      resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = resized;
  }
  const frame: SourceFrame = {
    kind: 'image',
    image: bitmap,
    width: bitmap.width,
    height: bitmap.height,
    id: ++imageIds,
  };
  return {
    kind: 'image',
    name,
    width: bitmap.width,
    height: bitmap.height,
    frame: () => frame,
    dispose: () => bitmap.close(),
  };
}

/** Types that may contain several frames (checked with ImageDecoder). */
const ANIMATABLE = ['image/gif', 'image/webp', 'image/png', 'image/apng'];

/** Animated image: frames switch on their own clock, like a looping video. */
function animatedHandle(anim: AnimatedFrames, name: string): SourceHandle {
  const { frames, durations } = anim;
  const total = durations.reduce((a, b) => a + b, 0);
  const starts = durations.map((_, i) => durations.slice(0, i).reduce((a, b) => a + b, 0));
  const baseId = imageIds;
  imageIds += frames.length;
  const first = frames[0]!;
  const frameOf = (i: number): SourceFrame => {
    const image = frames[i]!;
    return { kind: 'image', image, width: image.width, height: image.height, id: baseId + i + 1 };
  };
  const t0 = performance.now();
  const frameIndex = (ms: number) => {
    const t = ms % total;
    let i = starts.length - 1;
    while (i > 0 && starts[i]! > t) i--;
    return i;
  };
  return {
    kind: 'image',
    name,
    width: first.width,
    height: first.height,
    frame: () => frameOf(frameIndex(performance.now() - t0)),
    frameAt: (sec) => frameOf(frameIndex(sec * 1000)),
    loopSeconds: total / 1000,
    dispose: () => frames.forEach((f) => f.close()),
  };
}

function videoHandle(
  kind: 'video' | 'webcam',
  video: HTMLVideoElement,
  name: string,
  cleanup: () => void,
): SourceHandle {
  return {
    kind,
    name,
    get width() {
      return video.videoWidth;
    },
    get height() {
      return video.videoHeight;
    },
    video,
    frame: () =>
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0
        ? { kind: 'video', video, width: video.videoWidth, height: video.videoHeight }
        : null,
    dispose: () => {
      video.pause();
      cleanup();
      video.removeAttribute('src');
      video.srcObject = null;
      video.load();
    },
  };
}

function createVideoElement(): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  video.crossOrigin = 'anonymous';
  return video;
}

/** Play a video file or URL in a hidden <video>; frames are imported zero-copy by the renderer. */
export async function loadVideoSource(input: Blob | string, name: string): Promise<SourceHandle> {
  const video = createVideoElement();
  const url = typeof input === 'string' ? input : URL.createObjectURL(input);
  video.src = url;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new SourceError('decode', name));
  });
  await video.play().catch(() => undefined);
  const handle = videoHandle('video', video, name, () => {
    if (typeof input !== 'string') URL.revokeObjectURL(url);
  });
  handle.input = input;
  return handle;
}

export interface WebcamOptions {
  width: number;
  height: number;
  frameRate: number;
  deviceId?: string;
}

export async function openWebcam(opts: WebcamOptions): Promise<SourceHandle> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new SourceError('camera-missing', 'getUserMedia unavailable');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: opts.width },
        height: { ideal: opts.height },
        frameRate: { ideal: opts.frameRate },
        ...(opts.deviceId ? { deviceId: { exact: opts.deviceId } } : {}),
      },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new SourceError('camera-denied', name);
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
      throw new SourceError('camera-missing', name);
    throw new SourceError('camera-failed', String(err));
  }
  const video = createVideoElement();
  video.loop = false;
  video.srcObject = stream;
  await new Promise<void>((resolve) => {
    video.onloadeddata = () => resolve();
  });
  await video.play().catch(() => undefined);
  const track = stream.getVideoTracks()[0];
  return videoHandle('webcam', video, track?.label || 'Webcam', () => {
    for (const t of stream.getTracks()) t.stop();
  });
}

/** GPU-generated animated pattern — a stand-in for a 4K camera without decode or upload cost. */
export function syntheticSource(width: number, height: number, name: string): SourceHandle {
  const frame: SourceFrame = { kind: 'synthetic', width, height };
  return { kind: 'synthetic', name, width, height, frame: () => frame, dispose: () => undefined };
}

/** Guess the source type of a file. */
export function classifyFile(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (
    ['png', 'apng', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'ico', 'svg', 'tif', 'tiff', 'psd'].includes(
      ext,
    )
  )
    return 'image';
  if (['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv'].includes(ext)) return 'video';
  return null;
}
