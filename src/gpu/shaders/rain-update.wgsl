// Matrix rain — stream simulation. One invocation per stream; state stays on the GPU.
// stream = (head position, speed factor, trail-length factor, respawn delay; > 0 = waiting).
// Mirrors src/core/rain/streams.ts.

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> streams: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= P.frame.z * P.modes.w) {
    return;
  }
  let laneLen = f32(P.frame.w);
  let dt = P.adjustB.w;
  var s = streams[idx];

  if (s.w > 0.0) {
    s.w = s.w - dt;
    if (s.w <= 0.0) {
      // Spawn a new stream just before the lane start with fresh random factors.
      let h = hash3(idx, P.frame.x, P.frame.y);
      s.y = 0.6 + 0.8 * rand01(h);
      s.z = 0.6 + 0.8 * rand01(pcg(h));
      s.x = -rand01(pcg(h ^ 0x9e3779b9u)) * 3.0;
      s.w = 0.0;
    }
  } else {
    let speed = P.rainA.x * s.y;
    let len = max(2.0, P.rainA.z * s.z);
    s.x = s.x + speed * dt;
    if (s.x - len > laneLen) {
      // Leave the screen, wait a random time that realises the requested density.
      let h = hash3(idx, P.frame.x, P.frame.y ^ 0x85ebca6bu);
      let d = clamp(P.rainA.y, 0.02, 1.0);
      let meanDelay = (laneLen + len) / max(speed, 0.001) * (1.0 / d - 1.0);
      s.w = 0.0001 + 2.0 * meanDelay * rand01(h);
    }
  }
  streams[idx] = s;
}
