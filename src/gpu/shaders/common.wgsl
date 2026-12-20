// Shared declarations for every GLYPHFORGE WGSL pass.
// Layout must match src/gpu/params.ts (23 × vec4, 368 bytes).

struct Params {
  grid: vec4u,      // cols, rows, subX, subY
  glyphA: vec4u,    // rampStart, rampCount, rainStart, rainCount
  glyphB: vec4u,    // brailleStart, halfStart, atlasCols, flags
  modes: vec4u,     // glyphMode, colorMode, rainDirection, streamsPerLane
  srcSize: vec4f,   // srcW, srcH, 1/srcW, 1/srcH
  art: vec4f,       // offsetX, offsetY, cellW, cellH   (output pixels)
  outSize: vec4f,   // frameW, frameH, 1/frameW, 1/frameH
  atlas: vec4f,     // tile pitch u, tile pitch v, inner u, inner v
  atlasPad: vec4f,  // pad u, pad v, atlas width px, atlas height px
  adjustA: vec4f,   // brightness, contrast, gamma, saturation
  adjustB: vec4f,   // exposure, threshold, time (s), dt (s)
  fg: vec4f,
  bg: vec4f,
  rainA: vec4f,     // speed (cells/s), density, trail length (cells), mutation rate (1/s)
  rainB: vec4f,     // settle, reveal boost, reveal decay (s), head brightness
  rainHead: vec4f,
  rainTrail: vec4f,
  bloom: vec4f,     // strength, threshold, knee, spread
  frame: vec4u,     // frame index, seed, lane count, lane length
  gradShadow: vec4f,
  gradMid: vec4f,
  gradHigh: vec4f,
  look: vec4f,      // density bias (Intensity), -, -, -
}

const MODE_RAMP: u32 = 0u;
const MODE_BRAILLE: u32 = 1u;
const MODE_HALF: u32 = 2u;
const COLOR_ORIGINAL: u32 = 1u;
const COLOR_GRADIENT: u32 = 2u;

const FLAG_INVERT: u32 = 1u;
const FLAG_RAIN: u32 = 2u;
const FLAG_BLOOM: u32 = 4u;
const FLAG_DITHER: u32 = 8u;
const FLAG_TRANSPARENT: u32 = 16u;

// Cell flags (high 16 bits of cell.x)
const CELL_MIRROR: u32 = 1u;

const LUMA: vec3f = vec3f(0.2126, 0.7152, 0.0722);

fn luma(c: vec3f) -> f32 {
  return dot(c, LUMA);
}

// Shadow → midtone → highlight color for an image brightness 0..1.
fn gradientColor(l: f32) -> vec3f {
  let t = clamp(l, 0.0, 1.0);
  return select(mix(P.gradMid.rgb, P.gradHigh.rgb, t * 2.0 - 1.0), mix(P.gradShadow.rgb, P.gradMid.rgb, t * 2.0), t < 0.5);
}

// Ordered-dither threshold offset in [-0.5, 0.5) from a 4×4 Bayer matrix.
fn bayer4(p: vec2u) -> f32 {
  let x = p.x & 3u;
  let y = p.y & 3u;
  let xy = x ^ y;
  // Bit-interleave (y^x, x) → classic Bayer index 0..15.
  let v = ((xy & 1u) << 3u) | ((x & 1u) << 2u) | ((xy & 2u) >> 0u) | ((x & 2u) >> 1u);
  return (f32(v) + 0.5) / 16.0 - 0.5;
}

// PCG hash (Jarzynski & Olano, "Hash Functions for GPU Rendering").
fn pcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn hash3(a: u32, b: u32, c: u32) -> u32 {
  return pcg(a ^ pcg(b ^ pcg(c)));
}

fn rand01(h: u32) -> f32 {
  return f32(h) * (1.0 / 4294967295.0);
}

struct FullscreenOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

// Fullscreen triangle; uv (0,0) = top-left.
fn fullscreenVertex(vi: u32) -> FullscreenOut {
  let p = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u));
  var o: FullscreenOut;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
