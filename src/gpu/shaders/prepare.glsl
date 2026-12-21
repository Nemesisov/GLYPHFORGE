// Stage 1 — prepare (WebGL2 twin of prepare.wgsl): area-average the source into the analysis
// grid and apply exposure / brightness / contrast / saturation / gamma.
uniform sampler2D srcTex;
// AI person confidence (red channel), same framing as the source; 1×1 white when unused.
uniform sampler2D maskTex;
out vec4 outColor;

vec3 adjustColor(vec3 c) {
  vec3 x = c * exp2(P.adjustB.x);
  x = x + vec3(P.adjustA.x);
  x = (x - vec3(0.5)) * P.adjustA.y + vec3(0.5);
  x = mix(vec3(luma(x)), x, P.adjustA.w);
  x = clamp(x, 0.0, 1.0);
  return pow(x, vec3(1.0 / max(P.adjustA.z, 0.01)));
}

void main() {
  uvec2 dims = uvec2(P.grid.x * P.grid.z, P.grid.y * P.grid.w);
  uvec2 gid = uvec2(gl_FragCoord.xy);
  vec2 texel = 1.0 / vec2(dims);
  vec2 ratio = P.srcSize.xy * texel;
  uvec2 taps = clamp(uvec2(ceil(ratio * 0.5)), uvec2(1u), uvec2(12u));
  vec2 stepUv = texel / vec2(taps);
  vec2 base = vec2(gid) * texel + 0.5 * stepUv;
  vec3 acc = vec3(0.0);
  float mask = 0.0;
  for (uint j = 0u; j < taps.y; j++) {
    for (uint i = 0u; i < taps.x; i++) {
      vec2 uv = base + vec2(float(i), float(j)) * stepUv;
      vec4 smp = textureLod(srcTex, uv, 0.0);
      acc += smp.rgb;
      mask += subjectMask(smp, textureLod(maskTex, uv, 0.0).r);
    }
  }
  float n = float(taps.x * taps.y);
  // alpha = subject mask (1 everywhere when subject-only is off)
  outColor = vec4(adjustColor(acc / n), mask / n);
}
