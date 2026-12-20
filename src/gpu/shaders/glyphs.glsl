// Stage 6 — glyph raster (WebGL2 twin of glyphs.wgsl) into the HDR scene texture.
uniform highp usampler2D cells;
uniform sampler2D atlasTex;
out vec4 outColor;

void main() {
  bool transparent = (P.glyphB.w & FLAG_TRANSPARENT) != 0u;
  vec3 col = transparent ? vec3(0.0) : P.bg.rgb;
  float alpha = transparent ? 0.0 : 1.0;
  uint cols = P.grid.x;
  uint rows = P.grid.y;
  vec2 cf = (gl_FragCoord.xy - P.art.xy) / P.art.zw;
  if (cf.x >= 0.0 && cf.y >= 0.0 && cf.x < float(cols) && cf.y < float(rows)) {
    uvec2 c = min(uvec2(cf), uvec2(cols - 1u, rows - 1u));
    uvec4 cell = texelFetch(cells, ivec2(c), 0);
    vec2 local = fract(cf);
    uint glyph = cell.x & 0xffffu;
    uint flags = cell.x >> 16u;
    if ((flags & CELL_MIRROR) != 0u) local.x = 1.0 - local.x;
    vec4 bgc = unpackUnorm4(cell.z);
    col = mix(col, bgc.rgb, bgc.a);
    alpha = mix(alpha, 1.0, bgc.a);
    uint ac = P.glyphB.z;
    vec2 tile = vec2(float(glyph % ac), float(glyph / ac));
    vec2 uv = tile * P.atlas.xy + P.atlasPad.xy + local * P.atlas.zw;
    float a = textureLod(atlasTex, uv, 0.0).a;
    vec3 fgc = unpackUnorm4(cell.y).rgb * uintBitsToFloat(cell.w);
    col = col * (1.0 - a) + fgc * a;
    alpha = alpha * (1.0 - a) + a;
  }
  outColor = vec4(col, alpha);
}
