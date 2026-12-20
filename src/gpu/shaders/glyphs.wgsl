// Stage 6 — glyph raster: every output pixel looks up its cell, samples the glyph atlas and
// composites fg over the cell background over the global background. Output is HDR
// (rgba16float) so bright glyphs (> 1) can drive the bloom; alpha is premultiplied and only
// below 1 with a transparent background.

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> cells: array<vec4u>;
@group(0) @binding(2) var atlasTex: texture_2d<f32>;
@group(0) @binding(3) var atlasSampler: sampler;

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> FullscreenOut {
  return fullscreenVertex(vi);
}

@fragment
fn fs(in: FullscreenOut) -> @location(0) vec4f {
  let transparent = (P.glyphB.w & FLAG_TRANSPARENT) != 0u;
  var col = select(P.bg.rgb, vec3f(0.0), transparent);
  var alpha = select(1.0, 0.0, transparent);
  let cols = P.grid.x;
  let rows = P.grid.y;
  let cf = (in.pos.xy - P.art.xy) / P.art.zw;
  if (cf.x >= 0.0 && cf.y >= 0.0 && cf.x < f32(cols) && cf.y < f32(rows)) {
    let c = min(vec2u(cf), vec2u(cols - 1u, rows - 1u));
    let cell = cells[c.y * cols + c.x];
    var local = fract(cf);
    let glyph = cell.x & 0xffffu;
    let flags = cell.x >> 16u;
    if ((flags & CELL_MIRROR) != 0u) {
      local.x = 1.0 - local.x;
    }
    let bgc = unpack4x8unorm(cell.z);
    col = mix(col, bgc.rgb, bgc.a);
    alpha = mix(alpha, 1.0, bgc.a);
    let ac = P.glyphB.z;
    let tile = vec2f(f32(glyph % ac), f32(glyph / ac));
    let uv = tile * P.atlas.xy + P.atlasPad.xy + local * P.atlas.zw;
    let a = textureSampleLevel(atlasTex, atlasSampler, uv, 0.0).a;
    let fg = unpack4x8unorm(cell.y).rgb * bitcast<f32>(cell.w);
    col = col * (1.0 - a) + fg * a;
    alpha = alpha * (1.0 - a) + a;
  }
  return vec4f(col, alpha);
}
