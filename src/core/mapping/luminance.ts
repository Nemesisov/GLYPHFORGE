/**
 * Luminance helpers. Pure functions shared by the CPU fallback, tests and as the
 * reference implementation for the WGSL / GLSL shaders (keep them in sync).
 */

/** Rec. 709 luma weights applied to gamma-encoded (sRGB) components. */
export const LUMA_709 = [0.2126, 0.7152, 0.0722] as const;

/** Luma of a gamma-encoded RGB color, components in 0..1. */
export function luma(r: number, g: number, b: number): number {
  return LUMA_709[0] * r + LUMA_709[1] * g + LUMA_709[2] * b;
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Map a luminance (0..1) to an index into a ramp of `count` glyphs ordered dark → bright.
 * Uniform bins: each glyph covers 1/count of the luminance range.
 */
export function rampIndex(lum: number, count: number, invert = false): number {
  if (count <= 1) return 0;
  const l = clamp01(invert ? 1 - lum : lum);
  return Math.min(count - 1, Math.floor(l * count));
}
