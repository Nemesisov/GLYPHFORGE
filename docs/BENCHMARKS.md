# Benchmarks

Targets: PROMPT.md §11. Live: ≥ 60 FPS at 240 columns with glow + matrix rain on a mid-range dedicated
GPU (≥ 30 FPS on integrated graphics); braille ≥ 30 FPS; a 1920×1080 image converts in < 100 ms at
200 columns; 4K video export at least real time with hardware encoding.

## Method (built-in benchmark, Milestone 1)

- Each scenario renders into its own **1920×1080 offscreen canvas** as fast as possible — not paced by
  `requestAnimationFrame`, so the monitor refresh rate (60/240 Hz) does not cap the numbers. Wall time
  includes CPU encoding + GPU execution; the run waits for the GPU at the end of every chunk.
- Throughput scenarios run ≥ 2 s; chunk size grows until a chunk takes ≥ 150 ms, so the browser's
  "GPU work done" notification latency is a small share (Firefox only checks about every 100 ms).
- **FPS / ms/frame** = wall clock. **GPU ms** = sum of per-stage GPU timestamp queries (Chrome rounds
  WebGPU timestamps to 0.1 ms; averages over many frames, so ±0.05 ms per stage). Firefox WebGL2 has no
  timer queries.
- Image scenario: 11 conversions of a 1920×1080 image (re-uploaded each time, like opening a new file).
  "first" = cold (atlas build, buffer allocation); ms/frame = warm wall clock incl. completion wait;
  "submit+GPU" = CPU submit incl. upload + GPU execution (the actual processing time; judged against
  the 100 ms target).
- Synthetic sources are generated on the GPU (animated test pattern) and stand in for a 1080p / 4K
  camera. Real video: see "Live video" below.
- Unattended runs: dev server + `http://localhost:5173/?bench=auto` (results land in `bench-results/`).

## Test machine (Windows)

Windows 11 Pro (build 26300) · AMD Ryzen 7 9800X3D · 32 GB RAM · NVIDIA GeForce RTX 5070 Ti 16 GB
(driver 32.0.16.2101) · AMD Radeon iGPU (in the CPU) · 240 Hz monitor.

## Results

| Date | OS | GPU | Browser / App | Backend | Source | Columns | Mode / Effects | FPS | ms/frame | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGPU | Image 1920×1080 | 200 | ramp, glow | 216 | 4.63 | out 1920×1080; first 24.1 ms; submit+GPU 0.61 ms; GPU 0.06 ms (prep 0.00, cells 0.00, glyphs 0.02, bloom 0.04, comp 0.00); PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGPU | Synthetic 1920×1080 | 240 | ramp, rain + glow | 7883 | 0.13 | out 1920×1080; GPU 0.07 ms (src 0.01, prep 0.00, rain 0.00, cells 0.01, glyphs 0.01, bloom 0.03, comp 0.00); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, rain + glow | 5203 | 0.19 | out 1920×1080; GPU 0.15 ms (src 0.07, prep 0.03, rain 0.00, cells 0.00, glyphs 0.01, bloom 0.03, comp 0.00); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGPU | Synthetic 3840×2160 | 240 | braille, glow | 4533 | 0.22 | out 1920×1080; GPU 0.19 ms (src 0.07, prep 0.07, cells 0.00, glyphs 0.02, bloom 0.02, comp 0.01); PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, no effects | 6537 | 0.15 | out 1920×1080; GPU 0.14 ms (src 0.07, prep 0.05, cells 0.00, glyphs 0.01, comp 0.01) |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGL2 | Image 1920×1080 | 200 | ramp, glow | 342 | 2.92 | out 1920×1080; first 10.2 ms; submit+GPU 1.84 ms; GPU 0.09 ms (prep 0.02, cells 0.00, glyphs 0.03, bloom 0.03, comp 0.01); PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGL2 | Synthetic 1920×1080 | 240 | ramp, rain + glow | 6909 | 0.14 | out 1920×1080; GPU 0.10 ms (src 0.02, prep 0.02, rain 0.00, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGL2 | Synthetic 3840×2160 | 240 | ramp, rain + glow | 4470 | 0.22 | out 1920×1080; GPU 0.20 ms (src 0.08, prep 0.07, rain 0.00, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGL2 | Synthetic 3840×2160 | 240 | braille, glow | 4756 | 0.21 | out 1920×1080; GPU 0.19 ms (src 0.08, prep 0.05, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Chrome 159 | WebGL2 | Synthetic 3840×2160 | 240 | ramp, no effects | 5171 | 0.19 | out 1920×1080; GPU 0.22 ms (src 0.11, prep 0.08, cells 0.00, glyphs 0.02, comp 0.01) |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Edge 159 | WebGPU | Image 1920×1080 | 200 | ramp, glow | 185 | 5.42 | out 1920×1080; first 16.2 ms; submit+GPU 0.88 ms; GPU 0.07 ms (prep 0.01, cells 0.01, glyphs 0.02, bloom 0.02, comp 0.01); PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Edge 159 | WebGPU | Synthetic 1920×1080 | 240 | ramp, rain + glow | 6305 | 0.16 | out 1920×1080; GPU 0.09 ms (src 0.02, prep 0.01, rain 0.00, cells 0.00, glyphs 0.00, bloom 0.04, comp 0.02); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Edge 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, rain + glow | 4964 | 0.20 | out 1920×1080; GPU 0.17 ms (src 0.07, prep 0.04, rain 0.00, cells 0.00, glyphs 0.02, bloom 0.04, comp 0.00); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Edge 159 | WebGPU | Synthetic 3840×2160 | 240 | braille, glow | 4526 | 0.22 | out 1920×1080; GPU 0.19 ms (src 0.07, prep 0.07, cells 0.00, glyphs 0.02, bloom 0.02, comp 0.01); PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Edge 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, no effects | 6209 | 0.16 | out 1920×1080; GPU 0.12 ms (src 0.07, prep 0.03, cells 0.00, glyphs 0.02, comp 0.00) |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGPU | Image 1920×1080 | 200 | ramp, glow | 10 | 100.22 | out 1920×1080; first 69.1 ms; submit+GPU 3.09 ms; GPU 0.08 ms (prep 0.01, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGPU | Synthetic 1920×1080 | 240 | ramp, rain + glow | 3253 | 0.31 | out 1920×1080; GPU 0.09 ms (src 0.02, prep 0.01, rain 0.00, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGPU | Synthetic 3840×2160 | 240 | ramp, rain + glow | 2084 | 0.48 | out 1920×1080; GPU 0.18 ms (src 0.09, prep 0.03, rain 0.00, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.01); PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGPU | Synthetic 3840×2160 | 240 | braille, glow | 2085 | 0.48 | out 1920×1080; GPU 0.23 ms (src 0.08, prep 0.07, cells 0.00, glyphs 0.02, bloom 0.03, comp 0.04); PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGPU | Synthetic 3840×2160 | 240 | ramp, no effects | 3249 | 0.31 | out 1920×1080; GPU 0.18 ms (src 0.12, prep 0.04, cells 0.00, glyphs 0.02, comp 0.01) |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGL2 | Image 1920×1080 | 200 | ramp, glow | 112 | 8.90 | out 1920×1080; first 68.1 ms; no GPU timestamps; PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGL2 | Synthetic 1920×1080 | 240 | ramp, rain + glow | 7797 | 0.13 | out 1920×1080; no GPU timestamps; PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGL2 | Synthetic 3840×2160 | 240 | ramp, rain + glow | 3908 | 0.26 | out 1920×1080; no GPU timestamps; PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGL2 | Synthetic 3840×2160 | 240 | braille, glow | 4041 | 0.25 | out 1920×1080; no GPU timestamps; PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GPU (model hidden by the browser) | Firefox 162 | WebGL2 | Synthetic 3840×2160 | 240 | ramp, no effects | 4518 | 0.22 | out 1920×1080; no GPU timestamps |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Desktop app (Tauri 2) · WebView2 159 | WebGPU | Image 1920×1080 | 200 | ramp, glow | 135 | 7.41 | out 1920×1080; first 20.0 ms; GPU 0.08 ms; PASS ≤100 ms |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Desktop app (Tauri 2) · WebView2 159 | WebGPU | Synthetic 1920×1080 | 240 | ramp, rain + glow | 5484 | 0.18 | out 1920×1080; GPU 0.10 ms; PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Desktop app (Tauri 2) · WebView2 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, rain + glow | 4623 | 0.22 | out 1920×1080; GPU 0.15 ms; PASS ≥60 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Desktop app (Tauri 2) · WebView2 159 | WebGPU | Synthetic 3840×2160 | 240 | braille, glow | 4097 | 0.24 | out 1920×1080; GPU 0.20 ms; PASS ≥30 FPS |
| 2026-12-20 | Windows | NVIDIA GeForce RTX 5070 Ti | Desktop app (Tauri 2) · WebView2 159 | WebGPU | Synthetic 3840×2160 | 240 | ramp, no effects | 6894 | 0.15 | out 1920×1080; GPU 0.12 ms |

## Video export (4K, 3840×2160 @ 60 fps, H.264, 240 columns, rain + glow)

| Date | Browser | Backend | Source | Encoder | Hardware | Speed | × real time | Bitrate (target) |
|---|---|---|---|---|---|---|---|---|
| 2026-12-20 | Chrome 159 | WebGPU | synthetic 4K, 5 s | avc1.640034 | ✅ NVENC (via Media Foundation) | 133 FPS | **2.22×** | 42.0 (39.8) Mbit/s |
| 2026-12-20 | Desktop app · WebView2 159 | WebGPU | synthetic 4K, 10 s | avc1.640034 | ✅ NVENC (via Media Foundation) | 140 FPS | **2.34×** | 20.5 MB file, saved via native dialog; verified 3840×2160, 60 fps, 10.00 s |
| 2026-12-20 | Chrome 159 | WebGL2 | synthetic 4K, 5 s | avc1.640034 | ✅ | 133 FPS | **2.21×** | 41.8 (39.8) Mbit/s |
| 2026-12-20 | Edge 159 | WebGPU | synthetic 4K, 5 s | avc1.640034 | ✅ | 134 FPS | **2.23×** | 41.8 (39.8) Mbit/s |
| 2026-12-20 | Chrome 159 | WebGPU | **4K60 H.264 file**, 10 s (decode → GPU → encode) | avc1.640034 | ✅ | 142 FPS | **2.37×** | 40.5 (39.8) Mbit/s |
| 2026-12-20 | Chrome 159 | WebGPU | 4K60 H.264 file, 10 s | av01.0.13M.08 (AV1) | ✅ | 145 FPS | **2.41×** | 79.5 (39.8) Mbit/s ⚠ |
| 2026-12-20 | Chrome 159 | WebGPU | synthetic 4K, 6 s | avc1.640034 | ❌ software (forced, for comparison) | 77 FPS | 1.28× | 39.7 (39.8) Mbit/s |
| 2026-12-20 | Firefox 162 | WebGPU | synthetic 4K, 5 s | avc1.640034 | ❌ software (no HW encoder offered) | 18 FPS | 0.30× ❌ | 37.2 (39.8) Mbit/s |
| 2026-12-20 | Firefox 162 | WebGL2 | synthetic 4K, 5 s | avc1.640034 | ❌ software | 29 FPS | 0.49× ❌ | 36.6 (39.8) Mbit/s |

Exported files verified: 3840×2160, exactly 10.00 s, 60.00 fps, play back in Chrome.

**Hardware encoder availability in Chrome 159 (Windows, RTX 5070 Ti)** — `VideoEncoder.isConfigSupported`
with `prefer-hardware`: H.264 / HEVC / AV1 are offered up to 4096×2160 **at ≤ 30 fps**; above 1080p,
60 fps is rejected (Chrome reports the Media Foundation encoders that way, NVENC itself handles it).
Leaving out the optional `framerate` hint gets the hardware encoder at 4K60; H.264 rate control then
follows the frame timestamps (bitrate on target). AV1 overshoots ~2× without the hint (⚠ above) — to be
compensated in M9. VP9 has no hardware encoder on this GPU.

## Live video (preview loop)

- `test-2160p60.mp4` (4K60 H.264, 12 Mbit/s) at 240 columns with rain + glow, Chrome 159 / WebGPU:
  plays with **0 dropped frames** (`getVideoPlaybackQuality`), GPU ≈ 0.06 ms per frame at preview size,
  preview loop at the monitor's 240 Hz. Video frames are imported zero-copy (`importExternalTexture`).

## Not measured yet

- **AMD iGPU (integrated graphics):** Chrome/Edge on Windows run all WebGPU/WebGL work on one GPU chosen
  by Windows and ignore `powerPreference`; forcing the adapter with `--use-adapter-luid` made Chrome's GPU
  process fail to start. Needs: Windows Settings → System → Display → Graphics → Chrome → "Power saving",
  then `/?bench=auto&pref=low-power`.
- **Real 4K webcam:** needs camera permission on Daniel's machine (synthetic 4K source used instead).

## AI subject detection and export checks (2026-12-21, RTX 5070 Ti, Edge, WebGPU)

| Measurement | Result |
|---|---|
| Model load (MediaPipe runtime + Selfie Segmenter, first use) | 1.9 s |
| 1080p60 video, AI subject on | 240 FPS display; 60 segmentations/s (one per video frame); CPU 0.31 ms/frame (0.15 ms with AI off) |
| Video export with AI mask, 1280×720, 60 frames | 0.26 s (60 masks) |
| Video export 1920×1080, 60 frames, Matrix rain | H.264 0.26 s · VP9 0.57 s · AV1 0.21 s (all valid per ffprobe) |
| PNG export | 1280 / 3840 / 8192 px long side, RGBA, exact sizes |
| Fuzz: 150 random looks × 2 backends × 4 sources | 0 errors, 0 empty frames, 238 FPS |
