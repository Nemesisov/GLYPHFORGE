// Stage 4 + 5 — cells (WebGL2 twin of cells.wgsl). Renders one fragment per cell into
// MRT: location 0 = RGBA32UI cell (same packing as the WebGPU cell buffer),
//      location 1 = R32F rain reveal memory (ping-pong).
uniform highp sampler2D analysis;
uniform highp sampler2D streams;
uniform highp sampler2D prevReveal;
layout(location = 0) out uvec4 outCell;
layout(location = 1) out vec4 outReveal;

struct Cell {
  uint glyph;
  uint flags;
  vec3 fg;
  float bright;
  vec4 bg;
  float lum;
  float keep;  // subject-only: brightness factor of the image glyph (dimmed background)
};

// Background cells are left out entirely ("empty") instead of being dimmed.
bool subjectEmpty() {
  return uint(P.subject.x) != 0u && P.subjectB.y == 0u;
}

// Brightness that picks the glyph: inverted on request, plus the Intensity density bias.
float subLum(vec4 c) {
  float l = luma(c.rgb);
  return ((P.glyphB.w & FLAG_INVERT) != 0u ? 1.0 - l : l) + P.look.x;
}

float ditherAt(uvec2 p) {
  return (P.glyphB.w & FLAG_DITHER) != 0u ? bayer4(p) : 0.0;
}

vec3 inkColor(vec3 c, uvec2 cell) {
  if (P.modes.y == COLOR_ORIGINAL) return c;
  if (P.modes.y == COLOR_GRADIENT) return gradientColor(gradientPos(luma(c), cell));
  return P.fg.rgb;
}

uint brailleBit(uint row, uint col) {
  return row == 3u ? 6u + col : row + 3u * col;
}

vec4 loadA(uint x, uint y) {
  return texelFetch(analysis, ivec2(int(x), int(y)), 0);
}

Cell imageCell(uint cx, uint cy) {
  Cell o;
  o.glyph = 0u;
  o.flags = 0u;
  o.fg = vec3(0.0);
  o.bright = 1.0;
  o.bg = vec4(0.0);
  o.lum = 0.0;
  o.keep = 1.0;
  bool empty = subjectEmpty();
  uint mode = P.modes.x;
  bool original = P.modes.y == COLOR_ORIGINAL;
  float threshold = P.adjustB.y;

  if (mode == MODE_BRAILLE) {
    uint bits = 0u;
    uint lit = 0u;
    vec3 sum = vec3(0.0);
    vec3 litSum = vec3(0.0);
    float lsum = 0.0;
    float msum = 0.0;
    for (uint r = 0u; r < 4u; r++) {
      for (uint c = 0u; c < 2u; c++) {
        uvec2 p = uvec2(cx * 2u + c, cy * 4u + r);
        vec4 t = loadA(p.x, p.y);
        float m = t.a;
        msum += m;
        float l = (empty && m < 0.5) ? 0.0 : subLum(t);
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
    o.keep = empty ? 1.0 : mix(P.keyColor.w, 1.0, msum / 8.0);
    vec3 avg = lit > 0u ? litSum / float(lit) : sum / 8.0;
    o.fg = inkColor(avg, uvec2(cx, cy));
  } else if (mode == MODE_HALF) {
    vec4 top = loadA(cx, cy * 2u);
    vec4 bot = loadA(cx, cy * 2u + 1u);
    float mt = top.a;
    float mb = bot.a;
    bool outT = empty && mt < 0.5;
    bool outB = empty && mb < 0.5;
    float lt = outT ? 0.0 : subLum(top);
    float lb = outB ? 0.0 : subLum(bot);
    o.lum = 0.5 * (lt + lb);
    o.keep = empty ? 1.0 : mix(P.keyColor.w, 1.0, 0.5 * (mt + mb));
    if (original) {
      if (outT && outB) {
        o.glyph = P.subjectB.x;
      } else if (outT) {
        o.glyph = P.glyphB.y + 2u;
        o.fg = bot.rgb;
      } else {
        o.glyph = P.glyphB.y + 1u;
        o.fg = top.rgb;
        o.bg = outB ? vec4(0.0) : vec4(bot.rgb, 1.0);
      }
    } else {
      float tt = threshold + 0.6 * ditherAt(uvec2(cx, cy * 2u));
      float tb = threshold + 0.6 * ditherAt(uvec2(cx, cy * 2u + 1u));
      uint idx = (lt > tt ? 1u : 0u) | (lb > tb ? 2u : 0u);
      o.glyph = P.glyphB.y + idx;
      o.fg = inkColor(0.5 * (top.rgb + bot.rgb), uvec2(cx, cy));
    }
  } else {
    vec4 t = loadA(cx, cy);
    float l = clamp(subLum(t), 0.0, 1.0);
    o.lum = l;
    float m = t.a;
    uint n = max(P.glyphA.y, 1u);
    float ld = clamp(l + ditherAt(uvec2(cx, cy)) / float(n), 0.0, 1.0);
    o.glyph = P.glyphA.x + min(n - 1u, uint(floor(ld * float(n))));
    o.fg = inkColor(t.rgb, uvec2(cx, cy));
    if (empty && m < 0.5) {
      o.glyph = P.subjectB.x;
      o.lum = 0.0;
    } else if (!empty) {
      o.keep = mix(P.keyColor.w, 1.0, m);
    }
  }
  return o;
}

uint rainGlyph(uint cellIndex) {
  uint n = max(P.glyphA.w, 1u);
  float phase = rand01(pcg(cellIndex * 7919u + P.frame.y));
  uint tick = uint(floor(P.adjustB.z * P.rainA.w * (0.5 + phase) + phase * 977.0));
  return P.glyphA.z + hash3(cellIndex, tick, P.frame.y) % n;
}

void main() {
  uvec2 gid = uvec2(gl_FragCoord.xy);
  uint cols = P.grid.x;
  uint i = gid.y * cols + gid.x;
  Cell o = imageCell(gid.x, gid.y);
  float rv = texelFetch(prevReveal, ivec2(gid), 0).r;

  if ((P.glyphB.w & FLAG_RAIN) != 0u) {
    float laneLen = float(P.frame.w);
    uint lane = gid.x;
    float pos = float(gid.y);
    if (P.modes.z == 1u) { lane = gid.x; pos = laneLen - 1.0 - float(gid.y); }
    else if (P.modes.z == 2u) { lane = gid.y; pos = laneLen - 1.0 - float(gid.x); }
    else if (P.modes.z == 3u) { lane = gid.y; pos = float(gid.x); }

    float t = 0.0;
    bool head = false;
    uint spl = P.modes.w;
    for (uint k = 0u; k < spl; k++) {
      vec4 s = texelFetch(streams, ivec2(int(lane * spl + k), 0), 0);
      if (s.w > 0.0) continue;
      float len = max(2.0, P.rainA.z * s.z);
      float d = s.x - pos;
      if (d >= 0.0 && d < len) {
        t = max(t, 1.0 - d / len);
        head = head || d < 1.0;
      }
    }

    float decay = exp(-P.adjustB.w / max(P.rainB.z, 0.01));
    rv = max(rv * decay, head ? 1.0 : 0.0);

    float presence = clamp(P.rainB.x + rv * P.rainB.y, 0.0, 1.0);
    float imageB = presence * o.lum;
    float rainB = pow(t, 1.6) * mix(0.55, 1.0, o.lum);

    if (head) {
      o.glyph = rainGlyph(i);
      o.flags = CELL_MIRROR;
      o.fg = P.rainHead.rgb;
      o.bright = P.rainB.w;
      o.bg = vec4(0.0);
    } else if (rainB > imageB) {
      o.glyph = rainGlyph(i);
      o.flags = CELL_MIRROR;
      o.fg = P.rainTrail.rgb;
      o.bright = rainB;
      o.bg = vec4(0.0);
    } else {
      o.bright = presence;
      o.bg = o.bg * presence;
    }
  }

  if ((o.flags & CELL_MIRROR) == 0u) {
    o.bright *= o.keep;
    o.bg *= o.keep;
  }

  outCell = uvec4(
    (o.glyph & 0xffffu) | (o.flags << 16u),
    packUnorm4(vec4(o.fg, 1.0)),
    packUnorm4(o.bg),
    floatBitsToUint(o.bright)
  );
  outReveal = vec4(rv, 0.0, 0.0, 1.0);
}
