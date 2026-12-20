// Stage 4 + 5 — cells: per character cell, pick the glyph and colors from the analysis grid
// (ramp lookup, braille 2×4 bits, half-blocks), then blend in the matrix rain.
// Output: CellBuffer, 4 × u32 per cell = (glyph | flags << 16, fg rgba8, bg rgba8, brightness f32 bits).

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var analysis: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<vec4u>;
@group(0) @binding(3) var<storage, read> streams: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> reveal: array<f32>;

struct Cell {
  glyph: u32,
  flags: u32,
  fg: vec3f,
  bright: f32,
  bg: vec4f,
  lum: f32,
  // Subject-only: brightness factor for this cell's image glyph (dimmed background), 1 = full.
  keep: f32,
}

// Background cells are left out entirely ("empty") instead of being dimmed.
fn subjectEmpty() -> bool {
  return u32(P.subject.x) != 0u && P.subjectB.y == 0u;
}

// Brightness that picks the glyph: inverted on request, plus the Intensity density bias.
fn subLum(c: vec4f) -> f32 {
  let l = luma(c.rgb);
  return select(l, 1.0 - l, (P.glyphB.w & FLAG_INVERT) != 0u) + P.look.x;
}

// Ordered-dither offset for an analysis texel (0 when dithering is off).
fn ditherAt(p: vec2u) -> f32 {
  return select(0.0, bayer4(p), (P.glyphB.w & FLAG_DITHER) != 0u);
}

// Character color for a patch of the image with average color `c`.
fn inkColor(c: vec3f, cell: vec2u) -> vec3f {
  if (P.modes.y == COLOR_ORIGINAL) {
    return c;
  }
  if (P.modes.y == COLOR_GRADIENT) {
    return gradientColor(gradientPos(luma(c), cell));
  }
  return P.fg.rgb;
}

// Unicode braille dot numbering: rows 0..2 → bits 0..2 (left) / 3..5 (right), row 3 → bits 6 / 7.
fn brailleBit(row: u32, col: u32) -> u32 {
  if (row == 3u) {
    return 6u + col;
  }
  return row + 3u * col;
}

fn imageCell(cx: u32, cy: u32) -> Cell {
  var o: Cell;
  o.flags = 0u;
  o.bright = 1.0;
  o.bg = vec4f(0.0);
  o.keep = 1.0;
  let empty = subjectEmpty();
  let mode = P.modes.x;
  let original = P.modes.y == COLOR_ORIGINAL;
  let threshold = P.adjustB.y;

  if (mode == MODE_BRAILLE) {
    var bits = 0u;
    var lit = 0u;
    var sum = vec3f(0.0);
    var litSum = vec3f(0.0);
    var lsum = 0.0;
    var msum = 0.0;
    for (var r = 0u; r < 4u; r++) {
      for (var c = 0u; c < 2u; c++) {
        let p = vec2u(cx * 2u + c, cy * 4u + r);
        let t = textureLoad(analysis, p, 0);
        let m = t.a;
        msum += m;
        let l = select(subLum(t), 0.0, empty && m < 0.5);
        lsum += l;
        sum += t.rgb;
        if (l > threshold + 0.6 * ditherAt(p)) {
          bits |= 1u << brailleBit(r, c);
          lit++;
          litSum += t.rgb;
        }
      }
    }
    o.glyph = P.glyphB.x + bits;
    o.lum = lsum / 8.0;
    o.keep = select(mix(P.keyColor.w, 1.0, msum / 8.0), 1.0, empty);
    let avg = select(sum / 8.0, litSum / f32(max(lit, 1u)), lit > 0u);
    o.fg = inkColor(avg, vec2u(cx, cy));
  } else if (mode == MODE_HALF) {
    let top = textureLoad(analysis, vec2u(cx, cy * 2u), 0);
    let bot = textureLoad(analysis, vec2u(cx, cy * 2u + 1u), 0);
    let mt = top.a;
    let mb = bot.a;
    let outT = empty && mt < 0.5;
    let outB = empty && mb < 0.5;
    let lt = select(subLum(top), 0.0, outT);
    let lb = select(subLum(bot), 0.0, outB);
    o.lum = 0.5 * (lt + lb);
    o.keep = select(mix(P.keyColor.w, 1.0, 0.5 * (mt + mb)), 1.0, empty);
    if (original) {
      if (outT && outB) {
        o.glyph = P.subjectB.x;
      } else if (outT) {
        o.glyph = P.glyphB.y + 2u; // ▄ : bottom half only
        o.fg = bot.rgb;
      } else {
        o.glyph = P.glyphB.y + 1u; // ▀ : fg = top half, bg = bottom half
        o.fg = top.rgb;
        o.bg = select(vec4f(bot.rgb, 1.0), vec4f(0.0), outB);
      }
    } else {
      let tt = threshold + 0.6 * ditherAt(vec2u(cx, cy * 2u));
      let tb = threshold + 0.6 * ditherAt(vec2u(cx, cy * 2u + 1u));
      let idx = select(0u, 1u, lt > tt) | select(0u, 2u, lb > tb);
      o.glyph = P.glyphB.y + idx;
      o.fg = inkColor(0.5 * (top.rgb + bot.rgb), vec2u(cx, cy));
    }
  } else {
    let t = textureLoad(analysis, vec2u(cx, cy), 0);
    let l = clamp(subLum(t), 0.0, 1.0);
    let m = t.a;
    o.lum = l;
    let n = max(P.glyphA.y, 1u);
    let ld = clamp(l + ditherAt(vec2u(cx, cy)) / f32(n), 0.0, 1.0);
    o.glyph = P.glyphA.x + min(n - 1u, u32(floor(ld * f32(n))));
    o.fg = inkColor(t.rgb, vec2u(cx, cy));
    if (empty && m < 0.5) {
      o.glyph = P.subjectB.x;
      o.lum = 0.0;
    } else if (!empty) {
      o.keep = mix(P.keyColor.w, 1.0, m);
    }
  }
  return o;
}

// A random rain glyph that mutates at its own pace (0.5–1.5 × mutation rate).
fn rainGlyph(cellIndex: u32) -> u32 {
  let n = max(P.glyphA.w, 1u);
  let phase = rand01(pcg(cellIndex * 7919u + P.frame.y));
  let tick = u32(floor(P.adjustB.z * P.rainA.w * (0.5 + phase) + phase * 977.0));
  return P.glyphA.z + hash3(cellIndex, tick, P.frame.y) % n;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let cols = P.grid.x;
  let rows = P.grid.y;
  if (gid.x >= cols || gid.y >= rows) {
    return;
  }
  let i = gid.y * cols + gid.x;
  var o = imageCell(gid.x, gid.y);

  if ((P.glyphB.w & FLAG_RAIN) != 0u) {
    let laneLen = f32(P.frame.w);
    var lane = gid.x;
    var pos = f32(gid.y);
    switch P.modes.z {
      case 1u: { lane = gid.x; pos = laneLen - 1.0 - f32(gid.y); } // up
      case 2u: { lane = gid.y; pos = laneLen - 1.0 - f32(gid.x); } // left
      case 3u: { lane = gid.y; pos = f32(gid.x); }                 // right
      default: { }                                                  // down
    }

    // Strongest stream covering this cell; t = 1 at the head, fading to 0 at the trail end.
    var t = 0.0;
    var head = false;
    let spl = P.modes.w;
    for (var k = 0u; k < spl; k++) {
      let s = streams[lane * spl + k];
      if (s.w > 0.0) {
        continue;
      }
      let len = max(2.0, P.rainA.z * s.z);
      let d = s.x - pos;
      if (d >= 0.0 && d < len) {
        t = max(t, 1.0 - d / len);
        head = head || d < 1.0;
      }
    }

    // Reveal memory: a passing head lights the image up, then it fades back to the settle level.
    let decay = exp(-P.adjustB.w / max(P.rainB.z, 0.01));
    let rv = max(reveal[i] * decay, select(0.0, 1.0, head));
    reveal[i] = rv;

    let presence = clamp(P.rainB.x + rv * P.rainB.y, 0.0, 1.0);
    let imageB = presence * o.lum;
    let rainB = pow(t, 1.6) * mix(0.55, 1.0, o.lum);

    if (head) {
      o.glyph = rainGlyph(i);
      o.flags = CELL_MIRROR;
      o.fg = P.rainHead.rgb;
      o.bright = P.rainB.w;
      o.bg = vec4f(0.0);
    } else if (rainB > imageB) {
      o.glyph = rainGlyph(i);
      o.flags = CELL_MIRROR;
      o.fg = P.rainTrail.rgb;
      o.bright = rainB;
      o.bg = vec4f(0.0);
    } else {
      o.bright = presence;
      o.bg = o.bg * presence;
    }
  }

  if ((o.flags & CELL_MIRROR) == 0u) {
    o.bright *= o.keep;
    o.bg *= o.keep;
  }

  cells[i] = vec4u(
    (o.glyph & 0xffffu) | (o.flags << 16u),
    pack4x8unorm(vec4f(clamp(o.fg, vec3f(0.0), vec3f(1.0)), 1.0)),
    pack4x8unorm(clamp(o.bg, vec4f(0.0), vec4f(1.0))),
    bitcast<u32>(o.bright),
  );
}
