import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../settings/defaults';
import { densityBias, resolveLook } from './intensity';

describe('Intensity', () => {
  it('is neutral at 0', () => {
    const s = defaultSettings();
    expect(resolveLook(s)).toBe(s);
    expect(densityBias(0)).toBe(0);
  });

  it('raises contrast, saturation, glow and density together', () => {
    const s = defaultSettings();
    s.adjust.intensity = 1;
    const r = resolveLook(s);
    expect(r.adjust.contrast).toBeGreaterThan(s.adjust.contrast);
    expect(r.adjust.saturation).toBeGreaterThan(s.adjust.saturation);
    expect(r.bloom.strength).toBeGreaterThan(s.bloom.strength);
    expect(densityBias(1)).toBeGreaterThan(0);
  });

  it('lowers them below 0, never to negative glow', () => {
    const s = defaultSettings();
    s.adjust.intensity = -1;
    const r = resolveLook(s);
    expect(r.adjust.contrast).toBeLessThan(s.adjust.contrast);
    expect(r.bloom.strength).toBe(0);
    expect(densityBias(-1)).toBeLessThan(0);
  });

  it('is cached per settings object and keeps untouched sections by reference', () => {
    const s = defaultSettings();
    s.adjust.intensity = 0.5;
    const r = resolveLook(s);
    expect(resolveLook(s)).toBe(r);
    expect(r.characters).toBe(s.characters);
    expect(r.rain).toBe(s.rain);
  });

  it('clamps out-of-range values', () => {
    expect(densityBias(5)).toBe(densityBias(1));
    expect(densityBias(Number.NaN)).toBe(0);
  });
});
