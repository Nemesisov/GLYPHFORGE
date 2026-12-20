import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../settings/defaults';
import { flowLoopSeconds, flowPhase, flowWave } from './flow';

describe('gradient flow', () => {
  it('is still when disabled', () => {
    const f = defaultSettings().flow;
    expect(flowPhase(f, 12.3)).toBe(0);
    expect(flowLoopSeconds(f)).toBeNull();
  });

  it('cycles once per 1/speed seconds (seamless loop)', () => {
    const f = { ...defaultSettings().flow, enabled: true, speed: 0.5 };
    expect(flowLoopSeconds(f)).toBe(2);
    expect(flowPhase(f, 0)).toBe(0);
    expect(flowPhase(f, 1)).toBeCloseTo(0.5);
    expect(flowPhase(f, 2)).toBeCloseTo(0);
    // Precise even after a long session.
    expect(flowPhase(f, 3600 * 10 + 1)).toBeCloseTo(0.5, 9);
  });

  it('wave shapes stay in 0..1 and repeat with period 1', () => {
    for (const w of ['sine', 'triangle', 'sawtooth'] as const) {
      for (let x = -2; x <= 2; x += 0.125) {
        const v = flowWave(w, x);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(flowWave(w, x + 1)).toBeCloseTo(v, 9);
      }
    }
    expect(flowWave('sine', 0)).toBeCloseTo(0);
    expect(flowWave('sine', 0.5)).toBeCloseTo(1);
    expect(flowWave('triangle', 0.5)).toBeCloseTo(1);
    expect(flowWave('sawtooth', 0.75)).toBeCloseTo(0.75);
  });
});
