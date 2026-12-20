// Matrix rain stream simulation (WebGL2 twin of rain-update.wgsl).
// Stream state lives in an RGBA32F texture (one texel per stream), ping-ponged every frame.
uniform highp sampler2D prevStreams;
out vec4 outState;

void main() {
  uint idx = uint(gl_FragCoord.x);
  vec4 s = texelFetch(prevStreams, ivec2(int(idx), 0), 0);
  float laneLen = float(P.frame.w);
  float dt = P.adjustB.w;

  if (s.w > 0.0) {
    s.w = s.w - dt;
    if (s.w <= 0.0) {
      uint h = hash3(idx, P.frame.x, P.frame.y);
      s.y = 0.6 + 0.8 * rand01(h);
      s.z = 0.6 + 0.8 * rand01(pcg(h));
      s.x = -rand01(pcg(h ^ 0x9e3779b9u)) * 3.0;
      s.w = 0.0;
    }
  } else {
    float speed = P.rainA.x * s.y;
    float len = max(2.0, P.rainA.z * s.z);
    s.x = s.x + speed * dt;
    if (s.x - len > laneLen) {
      uint h = hash3(idx, P.frame.x, P.frame.y ^ 0x85ebca6bu);
      float d = clamp(P.rainA.y, 0.02, 1.0);
      float meanDelay = (laneLen + len) / max(speed, 0.001) * (1.0 / d - 1.0);
      s.w = 0.0001 + 2.0 * meanDelay * rand01(h);
    }
  }
  outState = s;
}
