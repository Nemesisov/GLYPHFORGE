/**
 * Gradient flow helpers shared by the GPU params and the tests. The shader evaluates
 * `wave(u · scale − phase)` per cell, where u is the cell position along the flow direction.
 */
import type { FlowDirection, FlowSettings, FlowWave } from '../settings/types';

export const FLOW_DIRECTION_ID: Record<FlowDirection, number> = {
  right: 0,
  left: 1,
  down: 2,
  up: 3,
  diagonal: 4,
  radial: 5,
};

export const FLOW_WAVE_ID: Record<FlowWave, number> = { sine: 0, triangle: 1, sawtooth: 2 };

/**
 * Phase in [0, 1) at `time` seconds. Computed in double precision on the CPU so the animation
 * stays smooth after hours (a float32 `time × speed` on the GPU would start to stutter).
 * One full cycle takes 1 / speed seconds → that is the seamless loop length.
 */
export function flowPhase(flow: FlowSettings, time: number): number {
  if (!flow.enabled || !Number.isFinite(time)) return 0;
  const p = time * flow.speed;
  return p - Math.floor(p);
}

/** Seconds for one seamless loop, or null when the flow is off or still. */
export function flowLoopSeconds(flow: FlowSettings): number | null {
  return flow.enabled && flow.speed > 0 ? 1 / flow.speed : null;
}

/** CPU reference of the shader wave (used by tests): x in any range → 0..1. */
export function flowWave(wave: FlowWave, x: number): number {
  const f = x - Math.floor(x);
  if (wave === 'sawtooth') return f;
  if (wave === 'triangle') return 1 - Math.abs(2 * f - 1);
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * f);
}
