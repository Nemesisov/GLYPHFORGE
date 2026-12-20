// Synthetic animated test source, generated on the GPU at any resolution (e.g. 3840×2160).
// Stands in for a 4K webcam when benchmarking: no decode, no upload, deterministic content.

@group(0) @binding(0) var<uniform> P: Params;

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> FullscreenOut {
  return fullscreenVertex(vi);
}

@fragment
fn fs(in: FullscreenOut) -> @location(0) vec4f {
  let res = P.srcSize.xy;
  let t = P.adjustB.z;
  let aspect = res.x / res.y;
  let p = (in.uv - 0.5) * vec2f(aspect, 1.0);

  // Slowly moving colored background waves.
  var col = vec3f(0.06, 0.07, 0.09)
    + 0.07 * vec3f(sin(p.x * 3.0 + t * 0.7), sin(p.y * 4.0 - t * 0.5), sin((p.x + p.y) * 2.0 + t * 0.3));

  // Expanding rings.
  let ring = abs(fract(length(p) * 5.0 - t * 0.35) - 0.5);
  col += vec3f(0.10, 0.12, 0.16) * smoothstep(0.08, 0.0, ring);

  // Three lit spheres orbiting the frame.
  let light = normalize(vec3f(cos(t * 0.5), 0.7, 0.9));
  for (var k = 0; k < 3; k++) {
    let fk = f32(k);
    let center = vec2f(sin(t * 0.55 + fk * 2.1) * 0.55 * aspect * 0.6, cos(t * 0.43 + fk * 1.7) * 0.28);
    let radius = 0.16 + 0.05 * fk;
    let d = p - center;
    let r2 = dot(d, d) / (radius * radius);
    if (r2 < 1.0) {
      let n = vec3f(d / radius, sqrt(1.0 - r2));
      let diff = max(dot(n, light), 0.0);
      let spec = pow(max(dot(reflect(-light, n), vec3f(0.0, 0.0, 1.0)), 0.0), 24.0);
      let base = vec3f(0.9, 0.35 + 0.3 * fk, 0.6 - 0.2 * fk);
      col = base * (0.12 + 0.88 * diff) + vec3f(spec);
    }
  }

  // Sensor-like noise so the content changes every frame like a real camera.
  let px = vec2u(in.pos.xy);
  let n = rand01(hash3(px.x, px.y, P.frame.x)) - 0.5;
  col += vec3f(n * 0.035);
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
