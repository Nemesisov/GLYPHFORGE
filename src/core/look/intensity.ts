/**
 * The "Intensity" master slider (−1..1, 0 = neutral) drives several settings at once:
 * contrast, saturation, glow strength (applied here, on the CPU, once per settings change) and
 * ink density (a luminance bias applied on the GPU, see `densityBias`).
 */
import type { RenderSettings } from '../settings/types';

const clamp1 = (v: number) => Math.min(1, Math.max(-1, Number.isFinite(v) ? v : 0));

/** Luminance added before characters are chosen: more ink at +1, less at −1. */
export function densityBias(intensity: number): number {
  return 0.12 * clamp1(intensity);
}

const cache = new WeakMap<RenderSettings, RenderSettings>();

/**
 * Settings as the renderer should use them, with Intensity folded into contrast, saturation and
 * glow. Returns the same object for the same input (so per-frame calls are free) and keeps all
 * untouched sections by reference (the renderers cache glyph tables per `characters` object).
 */
export function resolveLook(s: RenderSettings): RenderSettings {
  const i = clamp1(s.adjust.intensity);
  if (i === 0) return s;
  let r = cache.get(s);
  if (!r) {
    r = {
      ...s,
      adjust: {
        ...s.adjust,
        contrast: s.adjust.contrast * (1 + 0.5 * i),
        saturation: s.adjust.saturation * (1 + 0.6 * i),
      },
      bloom: { ...s.bloom, strength: Math.max(0, s.bloom.strength * (1 + i)) },
    };
    cache.set(s, r);
  }
  return r;
}
