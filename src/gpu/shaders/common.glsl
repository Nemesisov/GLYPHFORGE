// Shared declarations for every GLYPHFORGE GLSL ES 3.00 pass (WebGL2 fallback).
// Uniform block layout must match src/gpu/params.ts and common.wgsl (27 × vec4, std140).
// Texel row 0 of every offscreen texture = top of the image (same as WebGPU); only the final
// composite to the canvas flips Y.

layout(std140) uniform Params {
  uvec4 grid;      // cols, rows, subX, subY
  uvec4 glyphA;    // rampStart, rampCount, rainStart, rainCount
  uvec4 glyphB;    // brailleStart, halfStart, atlasCols, flags
  uvec4 modes;     // glyphMode, colorMode, rainDirection, streamsPerLane
  vec4 srcSize;    // srcW, srcH, 1/srcW, 1/srcH
  vec4 art;        // offsetX, offsetY, cellW, cellH
  vec4 outSize;    // frameW, frameH, 1/frameW, 1/frameH
  vec4 atlas;      // tile pitch u, tile pitch v, inner u, inner v
  vec4 atlasPad;   // pad u, pad v, atlas width, atlas height
  vec4 adjustA;    // brightness, contrast, gamma, saturation
  vec4 adjustB;    // exposure, threshold, time, dt
  vec4 fg;
  vec4 bg;
  vec4 rainA;      // speed, density, trail length, mutation rate
  vec4 rainB;      // settle, reveal boost, reveal decay, head brightness
  vec4 rainHead;
  vec4 rainTrail;
  vec4 bloom;      // strength, threshold, knee, spread
  uvec4 frame;     // frame index, seed, lane count, lane length
  vec4 gradShadow;
  vec4 gradMid;
  vec4 gradHigh;
  vec4 look;       // density bias (Intensity), flow amount, flow phase 0..1, flow scale
  vec4 flow;       // flow direction id, flow wave id, -, -
  vec4 subject;    // mode (0 off, 1 luma, 2 color, 3 alpha), threshold / tolerance, softness, invert
  vec4 keyColor;   // key color rgb, background dim
  uvec4 subjectB;  // blank glyph index, background mode (0 empty, 1 dimmed), -, -
} P;

const uint MODE_RAMP = 0u;
const uint MODE_BRAILLE = 1u;
const uint MODE_HALF = 2u;
const uint COLOR_ORIGINAL = 1u;
const uint COLOR_GRADIENT = 2u;
const uint FLAG_INVERT = 1u;
const uint FLAG_RAIN = 2u;
const uint FLAG_BLOOM = 4u;
const uint FLAG_DITHER = 8u;
const uint FLAG_TRANSPARENT = 16u;
const uint CELL_MIRROR = 1u;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float luma(vec3 c) {
  return dot(c, LUMA);
}

// Shadow -> midtone -> highlight color for an image brightness 0..1.
vec3 gradientColor(float l) {
  float t = clamp(l, 0.0, 1.0);
  return t < 0.5 ? mix(P.gradShadow.rgb, P.gradMid.rgb, t * 2.0) : mix(P.gradMid.rgb, P.gradHigh.rgb, t * 2.0 - 1.0);
}

// Gradient flow: position of a cell along the flow direction (0..1, radial: centre -> corner).
float flowPos(uvec2 cell) {
  vec2 uv = (vec2(cell) + 0.5) / vec2(P.grid.xy);
  uint d = uint(P.flow.x);
  if (d == 1u) return 1.0 - uv.x;
  if (d == 2u) return uv.y;
  if (d == 3u) return 1.0 - uv.y;
  if (d == 4u) return 0.5 * (uv.x + uv.y);
  if (d == 5u) return length(uv - 0.5) * 1.41421356;
  return uv.x;
}

float flowWave(float x) {
  float f = fract(x);
  uint w = uint(P.flow.y);
  if (w == 1u) return 1.0 - abs(2.0 * f - 1.0);
  if (w == 2u) return f;
  return 0.5 - 0.5 * cos(6.28318531 * f);
}

float gradientPos(float l, uvec2 cell) {
  if (P.look.y <= 0.0) return l;
  return mix(l, flowWave(flowPos(cell) * P.look.w - P.look.z), P.look.y);
}

// Subject mask of one source sample (original colors, before adjustments): 1 = subject,
// 0 = background; always 1 when off. Averaged into the analysis alpha by the prepare pass.
// `ai` is the AI person confidence at this sample (mode 4), sampled by the prepare pass.
float subjectMask(vec4 c, float ai) {
  uint mode = uint(P.subject.x);
  if (mode == 0u) return 1.0;
  float v = c.a;
  if (mode == 1u) v = luma(c.rgb);
  else if (mode == 2u) v = distance(c.rgb, P.keyColor.rgb) * 0.57735027;
  else if (mode == 4u) v = ai;
  float s = P.subject.z;
  float m = smoothstep(P.subject.y - s, P.subject.y + s, v);
  return P.subject.w > 0.5 ? 1.0 - m : m;
}

// Ordered-dither threshold offset in [-0.5, 0.5) from a 4x4 Bayer matrix.
float bayer4(uvec2 p) {
  uint x = p.x & 3u;
  uint y = p.y & 3u;
  uint xy = x ^ y;
  uint v = ((xy & 1u) << 3u) | ((x & 1u) << 2u) | (xy & 2u) | ((x & 2u) >> 1u);
  return (float(v) + 0.5) / 16.0 - 0.5;
}

uint pcg(uint v) {
  uint state = v * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

uint hash3(uint a, uint b, uint c) {
  return pcg(a ^ pcg(b ^ pcg(c)));
}

float rand01(uint h) {
  return float(h) * (1.0 / 4294967295.0);
}

uint packUnorm4(vec4 v) {
  uvec4 u = uvec4(clamp(v, 0.0, 1.0) * 255.0 + 0.5);
  return u.x | (u.y << 8u) | (u.z << 16u) | (u.w << 24u);
}

vec4 unpackUnorm4(uint p) {
  return vec4(float(p & 255u), float((p >> 8u) & 255u), float((p >> 16u) & 255u), float(p >> 24u)) / 255.0;
}
