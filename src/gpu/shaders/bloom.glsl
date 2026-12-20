// Stage 7 — bloom chain + composite (WebGL2 twin of bloom.wgsl).
// Variant selected with #define PREFILTER | DOWN | UP | COMPOSITE.
uniform sampler2D srcTex;
uniform vec2 targetSize;
out vec4 outColor;

vec3 s(vec2 uv) {
  return textureLod(srcTex, uv, 0.0).rgb;
}

vec2 srcTexel() {
  return 1.0 / vec2(textureSize(srcTex, 0));
}

#ifdef COMPOSITE
uniform sampler2D sceneTex;
#endif

void main() {
#ifdef COMPOSITE
  // Default framebuffer has its origin bottom-left; offscreen textures are top-down.
  ivec2 px = ivec2(int(gl_FragCoord.x), int(targetSize.y) - 1 - int(gl_FragCoord.y));
  vec2 uv = (vec2(px) + 0.5) / targetSize;
  vec4 scene = texelFetch(sceneTex, px, 0);
  vec3 c = scene.rgb;
  if ((P.glyphB.w & FLAG_BLOOM) != 0u) c += s(uv) * P.bloom.x;
  c = clamp(c, 0.0, 1.0);
  // Premultiplied alpha: opaque unless the background is transparent.
  float a = (P.glyphB.w & FLAG_TRANSPARENT) != 0u ? clamp(max(scene.a, max(c.r, max(c.g, c.b))), 0.0, 1.0) : 1.0;
  outColor = vec4(c, a);
#else
  vec2 uv = gl_FragCoord.xy / targetSize;
  #ifdef PREFILTER
    vec2 ts = srcTexel();
    vec3 c = 0.25 * (s(uv + ts * vec2(-1.0, -1.0)) + s(uv + ts * vec2(1.0, -1.0))
                   + s(uv + ts * vec2(-1.0, 1.0)) + s(uv + ts * vec2(1.0, 1.0)));
    float br = max(c.r, max(c.g, c.b));
    float th = P.bloom.y;
    float knee = max(P.bloom.z, 1e-4);
    float soft = clamp(br - th + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 1e-4);
    float contrib = max(soft, br - th) / max(br, 1e-4);
    outColor = vec4(c * contrib, 1.0);
  #endif
  #ifdef DOWN
    vec2 h = srcTexel() * 0.5 * P.bloom.w;
    vec3 c = s(uv) * 4.0 + s(uv - h) + s(uv + h) + s(uv + vec2(h.x, -h.y)) + s(uv - vec2(h.x, -h.y));
    outColor = vec4(c * 0.125, 1.0);
  #endif
  #ifdef UP
    vec2 h = srcTexel() * 0.5 * P.bloom.w;
    vec3 c = s(uv + vec2(-h.x * 2.0, 0.0)) + s(uv + vec2(h.x * 2.0, 0.0))
           + s(uv + vec2(0.0, -h.y * 2.0)) + s(uv + vec2(0.0, h.y * 2.0));
    c += 2.0 * (s(uv + vec2(-h.x, h.y)) + s(uv + vec2(h.x, h.y)) + s(uv + vec2(h.x, -h.y)) + s(uv + vec2(-h.x, -h.y)));
    outColor = vec4(c * (1.0 / 12.0), 1.0);
  #endif
#endif
}
