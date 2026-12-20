/**
 * Matrix-rain stream state. Each lane (a column for down/up rain, a row for left/right) carries
 * `STREAMS_PER_LANE` streams. State lives in a GPU storage buffer as vec4f per stream:
 *   x = head position along the lane (cells), y = speed factor, z = trail-length factor,
 *   w = respawn delay in seconds (> 0 = waiting, 0 = active).
 * Speed and length are stored as factors so slider changes apply immediately.
 * The GPU update shader (`rain-update.wgsl` / `.glsl`) mirrors `respawnDelay`.
 */
import type { Grid } from '../layout/grid';
import type { RainDirection, RainSettings } from '../settings/types';

export const STREAMS_PER_LANE = 2;
export const STREAM_FLOATS = 4;

export function laneGeometry(
  grid: Grid,
  direction: RainDirection,
): { laneCount: number; laneLength: number } {
  return direction === 'down' || direction === 'up'
    ? { laneCount: grid.cols, laneLength: grid.rows }
    : { laneCount: grid.rows, laneLength: grid.cols };
}

/**
 * Mean waiting time before a stream respawns so that, on average, each stream is active for
 * `density` of the time. Active time = (laneLength + trail) / speed.
 */
export function meanRespawnDelay(laneLength: number, trail: number, speed: number, density: number): number {
  const d = Math.min(1, Math.max(0.02, density));
  const active = (laneLength + trail) / Math.max(0.001, speed);
  return active * (1 / d - 1);
}

/** Random initial state: about `density` of the streams are already mid-screen, the rest wait. */
export function initStreams(
  laneCount: number,
  laneLength: number,
  rain: Pick<RainSettings, 'speed' | 'density' | 'trailLength'>,
  random: () => number = Math.random,
): Float32Array {
  const n = laneCount * STREAMS_PER_LANE;
  const out = new Float32Array(n * STREAM_FLOATS);
  for (let i = 0; i < n; i++) {
    const speedF = 0.6 + 0.8 * random();
    const lenF = 0.6 + 0.8 * random();
    const len = Math.max(2, rain.trailLength * lenF);
    const o = i * STREAM_FLOATS;
    out[o + 1] = speedF;
    out[o + 2] = lenF;
    if (random() < rain.density) {
      out[o] = random() * (laneLength + len);
      out[o + 3] = 0;
    } else {
      out[o] = 0;
      out[o + 3] =
        0.0001 + random() * 2 * meanRespawnDelay(laneLength, len, rain.speed * speedF, rain.density);
    }
  }
  return out;
}
