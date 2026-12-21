/** GIF frame delays are whole hundredths of a second (10 ms steps, 20 ms minimum for browsers). */
export function gifDelayMs(fps: number): number {
  return Math.max(20, Math.round(100 / fps) * 10);
}

/** Largest long side allowed for a GIF (file size and encode time grow with the pixel count). */
export const MAX_GIF_SIDE = 1280;

/** Longest GIF in seconds (a whole long video would be hundreds of MB). */
export const MAX_GIF_SECONDS = 30;
