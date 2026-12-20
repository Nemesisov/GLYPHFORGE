// Stage 7 — glow / bloom (dual-filter blur chain) and final composite to the canvas.
// fsPrefilter: scene → ½ res with soft threshold. fsDown: ½ → ¼ … fsUp: additive tent upsample.
// fsComposite: scene + bloom × strength, clamped to the display range. Premultiplied alpha:
// opaque unless the background is transparent; glow then stays visible as its own coverage.

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

fn s(uv: vec2f) -> vec3f {
  return textureSampleLevel(srcTex, samp, uv, 0.0).rgb;
}

fn srcTexel() -> vec2f {
  return 1.0 / vec2f(textureDimensions(srcTex));
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> FullscreenOut {
  return fullscreenVertex(vi);
}

@fragment
fn fsPrefilter(in: FullscreenOut) -> @location(0) vec4f {
  let ts = srcTexel();
  let c = 0.25 * (s(in.uv + ts * vec2f(-1.0, -1.0)) + s(in.uv + ts * vec2f(1.0, -1.0))
                + s(in.uv + ts * vec2f(-1.0, 1.0)) + s(in.uv + ts * vec2f(1.0, 1.0)));
  let br = max(c.r, max(c.g, c.b));
  let th = P.bloom.y;
  let knee = max(P.bloom.z, 1e-4);
  var soft = clamp(br - th + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  let contrib = max(soft, br - th) / max(br, 1e-4);
  return vec4f(c * contrib, 1.0);
}

@fragment
fn fsDown(in: FullscreenOut) -> @location(0) vec4f {
  let h = srcTexel() * 0.5 * P.bloom.w;
  let c = s(in.uv) * 4.0
    + s(in.uv - h) + s(in.uv + h)
    + s(in.uv + vec2f(h.x, -h.y)) + s(in.uv - vec2f(h.x, -h.y));
  return vec4f(c * 0.125, 1.0);
}

@fragment
fn fsUp(in: FullscreenOut) -> @location(0) vec4f {
  let h = srcTexel() * 0.5 * P.bloom.w;
  var c = s(in.uv + vec2f(-h.x * 2.0, 0.0)) + s(in.uv + vec2f(h.x * 2.0, 0.0))
        + s(in.uv + vec2f(0.0, -h.y * 2.0)) + s(in.uv + vec2f(0.0, h.y * 2.0));
  c += 2.0 * (s(in.uv + vec2f(-h.x, h.y)) + s(in.uv + vec2f(h.x, h.y))
            + s(in.uv + vec2f(h.x, -h.y)) + s(in.uv + vec2f(-h.x, -h.y)));
  return vec4f(c * (1.0 / 12.0), 1.0);
}

// Composite: binding 1 = bloom (½ res, or the scene itself when bloom is off), binding 3 = scene.
@group(0) @binding(3) var sceneTex: texture_2d<f32>;

@fragment
fn fsComposite(in: FullscreenOut) -> @location(0) vec4f {
  let scene = textureLoad(sceneTex, vec2u(in.pos.xy), 0);
  var c = scene.rgb;
  if ((P.glyphB.w & FLAG_BLOOM) != 0u) {
    c += s(in.uv) * P.bloom.x;
  }
  c = clamp(c, vec3f(0.0), vec3f(1.0));
  var a = 1.0;
  if ((P.glyphB.w & FLAG_TRANSPARENT) != 0u) {
    a = clamp(max(scene.a, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  }
  return vec4f(c, a);
}
