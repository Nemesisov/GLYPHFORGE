import { describe, expect, it } from 'vitest';
import { initStreams, laneGeometry, meanRespawnDelay, STREAM_FLOATS, STREAMS_PER_LANE } from './streams';

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('rain streams', () => {
  it('uses columns as lanes for vertical rain and rows for horizontal rain', () => {
    const grid = { cols: 120, rows: 40, subX: 1, subY: 1 };
    expect(laneGeometry(grid, 'down')).toEqual({ laneCount: 120, laneLength: 40 });
    expect(laneGeometry(grid, 'left')).toEqual({ laneCount: 40, laneLength: 120 });
  });

  it('has no delay at full density and longer delays at low density', () => {
    expect(meanRespawnDelay(40, 10, 10, 1)).toBe(0);
    expect(meanRespawnDelay(40, 10, 10, 0.25)).toBeCloseTo(5 * 3);
  });

  it('initialises roughly `density` of the streams as active', () => {
    const lanes = 2000;
    const data = initStreams(lanes, 50, { speed: 10, density: 0.3, trailLength: 12 }, seeded(42));
    expect(data.length).toBe(lanes * STREAMS_PER_LANE * STREAM_FLOATS);
    let active = 0;
    for (let i = 0; i < lanes * STREAMS_PER_LANE; i++) if (data[i * STREAM_FLOATS + 3] === 0) active++;
    expect(active / (lanes * STREAMS_PER_LANE)).toBeGreaterThan(0.25);
    expect(active / (lanes * STREAMS_PER_LANE)).toBeLessThan(0.35);
  });
});
