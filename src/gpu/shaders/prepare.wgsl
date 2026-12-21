// Stage 1 — prepare: area-average the source down to the analysis grid
// (cols·subX × rows·subY texels) and apply exposure / brightness / contrast / saturation / gamma.
// Alpha receives the subject mask, keyed on the original source colors.
// The source binding (`srcTex` + `sampleSource`) is injected by the host for either a
// texture_external (video, webcam, VideoFrame — zero copy) or a texture_2d (images, synthetic).

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(2) var srcSampler: sampler;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba16float, write>;
// AI person confidence (red channel), same framing as the source; 1×1 white when unused.
@group(0) @binding(4) var maskTex: texture_2d<f32>;

fn adjustColor(c: vec3f) -> vec3f {
  var x = c * exp2(P.adjustB.x);                         // exposure (EV)
  x = x + vec3f(P.adjustA.x);                            // brightness
  x = (x - vec3f(0.5)) * P.adjustA.y + vec3f(0.5);       // contrast
  x = mix(vec3f(luma(x)), x, P.adjustA.w);               // saturation
  x = clamp(x, vec3f(0.0), vec3f(1.0));
  return pow(x, vec3f(1.0 / max(P.adjustA.z, 0.01)));    // gamma
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dims = vec2u(P.grid.x * P.grid.z, P.grid.y * P.grid.w);
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }
  let texel = 1.0 / vec2f(dims);
  // Source pixels per analysis texel; each bilinear tap averages 2×2 source pixels.
  let ratio = P.srcSize.xy * texel;
  let taps = clamp(vec2u(ceil(ratio * 0.5)), vec2u(1u), vec2u(12u));
  let stepUv = texel / vec2f(taps);
  let base = vec2f(gid.xy) * texel + 0.5 * stepUv;
  var acc = vec3f(0.0);
  var mask = 0.0;
  for (var j = 0u; j < taps.y; j++) {
    for (var i = 0u; i < taps.x; i++) {
      let uv = base + vec2f(f32(i), f32(j)) * stepUv;
      let smp = sampleSource(uv);
      acc += smp.rgb;
      mask += subjectMask(smp, textureSampleLevel(maskTex, srcSampler, uv, 0.0).r);
    }
  }
  let n = f32(taps.x * taps.y);
  // alpha = subject mask (1 everywhere when subject-only is off)
  textureStore(outTex, gid.xy, vec4f(adjustColor(acc / n), mask / n));
}
