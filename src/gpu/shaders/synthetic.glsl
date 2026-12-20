// Synthetic animated test source (WebGL2 twin of synthetic.wgsl).
out vec4 outColor;

void main() {
  vec2 res = P.srcSize.xy;
  float t = P.adjustB.z;
  float aspect = res.x / res.y;
  vec2 uv = gl_FragCoord.xy / res; // texel row 0 = top
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  vec3 col = vec3(0.06, 0.07, 0.09)
    + 0.07 * vec3(sin(p.x * 3.0 + t * 0.7), sin(p.y * 4.0 - t * 0.5), sin((p.x + p.y) * 2.0 + t * 0.3));

  float ring = abs(fract(length(p) * 5.0 - t * 0.35) - 0.5);
  col += vec3(0.10, 0.12, 0.16) * smoothstep(0.08, 0.0, ring);

  vec3 light = normalize(vec3(cos(t * 0.5), 0.7, 0.9));
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 center = vec2(sin(t * 0.55 + fk * 2.1) * 0.55 * aspect * 0.6, cos(t * 0.43 + fk * 1.7) * 0.28);
    float radius = 0.16 + 0.05 * fk;
    vec2 d = p - center;
    float r2 = dot(d, d) / (radius * radius);
    if (r2 < 1.0) {
      vec3 n = vec3(d / radius, sqrt(1.0 - r2));
      float diff = max(dot(n, light), 0.0);
      float spec = pow(max(dot(reflect(-light, n), vec3(0.0, 0.0, 1.0)), 0.0), 24.0);
      vec3 base = vec3(0.9, 0.35 + 0.3 * fk, 0.6 - 0.2 * fk);
      col = base * (0.12 + 0.88 * diff) + vec3(spec);
    }
  }

  uvec2 px = uvec2(gl_FragCoord.xy);
  float n = rand01(hash3(px.x, px.y, P.frame.x)) - 0.5;
  col += vec3(n * 0.035);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
