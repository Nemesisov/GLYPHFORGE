import { describe, expect, it } from 'vitest';
import { luma, rampIndex } from './luminance';

describe('luma', () => {
  it('is 0 for black and 1 for white', () => {
    expect(luma(0, 0, 0)).toBe(0);
    expect(luma(1, 1, 1)).toBeCloseTo(1, 10);
  });
  it('weights green highest, blue lowest', () => {
    expect(luma(0, 1, 0)).toBeGreaterThan(luma(1, 0, 0));
    expect(luma(1, 0, 0)).toBeGreaterThan(luma(0, 0, 1));
  });
});

describe('rampIndex', () => {
  it('maps the luminance range onto uniform bins', () => {
    expect(rampIndex(0, 10)).toBe(0);
    expect(rampIndex(0.099, 10)).toBe(0);
    expect(rampIndex(0.1, 10)).toBe(1);
    expect(rampIndex(0.999, 10)).toBe(9);
    expect(rampIndex(1, 10)).toBe(9);
  });
  it('clamps out-of-range input', () => {
    expect(rampIndex(-1, 10)).toBe(0);
    expect(rampIndex(2, 10)).toBe(9);
  });
  it('inverts the ramp', () => {
    expect(rampIndex(0, 10, true)).toBe(9);
    expect(rampIndex(1, 10, true)).toBe(0);
  });
  it('handles single-glyph ramps', () => {
    expect(rampIndex(0.7, 1)).toBe(0);
  });
});
