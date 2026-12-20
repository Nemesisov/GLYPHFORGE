/** View actions shared by the stage toolbar, the video bar and keyboard shortcuts. */
import { cellAspectOf } from '../engine/frame-layout';
import { useAppStore } from '../state/app-store';
import { getSettings } from '../state/settings-store';
import { getEngine } from './engine-ref';

export const ZOOM_STEP = 1.25;
const MIN_CELL_CSS = 0.5;
const MAX_CELL_CSS = 96;

/** Cell width in CSS pixels at "100 %" (16 px line height). */
export function naturalCellCss(): number {
  const dpr = window.devicePixelRatio || 1;
  // Snapped to whole device pixels, like every zoom level (see Engine.setZoom).
  return Math.max(1, Math.round((16 / cellAspectOf(getSettings())) * dpr)) / dpr;
}

/** Zoom actions shared by the toolbar and keyboard shortcuts. */
export const zoomActions = {
  fit() {
    getEngine()?.setZoom(null);
    useAppStore.getState().set({ zoomed: false, pan: { x: 0, y: 0 } });
  },
  natural() {
    getEngine()?.setZoom(naturalCellCss());
    useAppStore.getState().set({ zoomed: true, pan: { x: 0, y: 0 } });
  },
  /** Multiply the cell size by `factor`; keeps the point `anchor` (relative to the stage centre) fixed. */
  step(factor: number, anchor = { x: 0, y: 0 }) {
    const e = getEngine();
    if (!e) return;
    const cur = e.displayedCellCss || e.fitCellCss || naturalCellCss();
    const dpr = window.devicePixelRatio || 1;
    let next = Math.min(MAX_CELL_CSS, Math.max(MIN_CELL_CSS, cur * factor));
    if (next * dpr >= 1) {
      // Whole device pixels (crisp); always move at least one pixel per step.
      let dev = Math.round(next * dpr);
      const curDev = Math.round(cur * dpr);
      if (dev === curDev) dev = curDev + (factor > 1 ? 1 : -1);
      next = Math.min(MAX_CELL_CSS, Math.max(MIN_CELL_CSS, dev / dpr));
    }
    const ratio = next / cur;
    const { pan } = useAppStore.getState();
    e.setZoom(next);
    useAppStore.getState().set({
      zoomed: true,
      pan: { x: anchor.x - (anchor.x - pan.x) * ratio, y: anchor.y - (anchor.y - pan.y) * ratio },
    });
  },
};

/** Play/pause the current video (Space). Returns false when there is no video. */
export function toggleVideo(): boolean {
  const video = getEngine()?.currentSource?.video;
  const kind = getEngine()?.currentSource?.kind;
  if (!video || kind !== 'video') return false;
  if (video.paused || video.ended) void video.play().catch(() => undefined);
  else video.pause();
  return true;
}

function currentVideo(): HTMLVideoElement | null {
  const src = getEngine()?.currentSource;
  return src?.kind === 'video' ? (src.video ?? null) : null;
}

export function seekVideo(seconds: number): void {
  const v = currentVideo();
  if (v) v.currentTime = seconds;
}

export function setVideoLoop(loop: boolean): void {
  const v = currentVideo();
  if (v) v.loop = loop;
}
