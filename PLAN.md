# GLYPHFORGE — Plan

Source of truth: `PROMPT.md`. This file = architecture, folder layout, milestones and a 1:1 feature checklist.
Tick an item **only** when it is verified working in the running app (browser or desktop build).
Item IDs follow the PROMPT.md sections (e.g. `4.7` = §4, 7th requirement). `(M3)` = milestone that delivers it.

---

## 1. Architecture overview

### 1.1 Layers

```
┌──────────────────────────── UI (React, src/ui) ─────────────────────────────┐
│ top bar · left panel sections · canvas (zoom/pan/split) · effect stack      │
│ all strings from src/i18n/en.ts                                             │
└───────────────▲───────────────────────────────┬─────────────────────────────┘
                │ selectors                     │ actions (undoable)
┌───────────────┴────────── State (Zustand, src/state) ───────────────────────┐
│ ProjectSettings (= a preset, JSON, versioned) · history (undo/redo,         │
│ drag-coalesced) · session autosave (IndexedDB) · share-URL codec            │
└───────────────┬─────────────────────────────────────────────────────────────┘
                │ settings snapshot per frame (no React in the hot path)
┌───────────────▼────────── Engine (src/engine) ──────────────────────────────┐
│ frame clock / timeline · source manager · render scheduler · export runner  │
└──────┬──────────────────────────┬───────────────────────────┬───────────────┘
       │                          │                           │
┌──────▼───────┐   ┌──────────────▼──────────────┐   ┌────────▼──────────────┐
│ Media        │   │ GPU backends (src/gpu)      │   │ Exporters (src/export)│
│ src/media    │   │  WebGPU  (WGSL compute)     │   │ text/ANSI/HTML/BBCode │
│ decoders,    │──▶│  WebGL2  (GLSL frag passes) │──▶│ PNG/JPG/WEBP/SVG      │
│ video, cam,  │   │  CPU     (worker + 2D)      │   │ GIF/MP4/WebM/ZIP/JSON │
│ GIF, synth   │   │ common interface + timings  │   │ terminal players      │
└──────────────┘   └─────────────────────────────┘   └───────────────────────┘
       ▲                          ▲                           │
┌──────┴──────────────────────────┴───────────────────────────▼───────────────┐
│ Core (src/core) — pure TypeScript, no DOM: settings schema, charsets,       │
│ luminance mapping, density sort, CPU dithering, palettes, color math,       │
│ text-export formatters, presets. 100 % unit-tested with Vitest.             │
└─────────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────────┐
│ Platform adapter (src/platform): open/save files, clipboard, dialogs.       │
│ web.ts (File System Access / download fallback)  ·  tauri.ts (later)        │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 GPU frame pipeline (identical stages on WebGPU and WebGL2)

```
Source: image | GIF frame | <video> | webcam | VideoFrame (export) | synthetic test pattern
   │  WebGPU: copyExternalImageToTexture (images) / importExternalTexture (video, zero-copy)
   │  WebGL2: texImage2D(video|bitmap) (GPU→GPU inside the browser)
   ▼
[1 prepare ]  area-average downscale to the analysis grid (cols·sx × rows·sy, sx/sy = sub-cell
              samples: 1×1 normal, 1×2 half-blocks, 2×4 braille); exposure, brightness,
              contrast, gamma, levels, saturation, noise, blur/sharpen
[2 features]  luminance, Sobel gradient (magnitude + angle), CLAHE local contrast, mask apply
[3 dither  ]  ordered (Bayer 2/4/8, blue-noise texture) per texel; error diffusion via
              single-workgroup wavefront compute (exact result, lag 2–3 per row) | CPU worker
[4 cells   ]  per cell: intensity curve, density cutoff, edge-aware glyph, ramp lookup,
              color mode → CellBuffer {glyph u16, flags, fg rgba8, bg rgba8}
[5 animate ]  matrix rain (stream state in GPU buffers, compute-updated), gradient flow,
              scramble, typewriter, glitch … (stackable, ordered by the effect stack)
[6 glyphs  ]  full-res raster: background designer → glyph atlas sampling → fg/bg colors
[7 post    ]  bloom (dual-filter down/up chain), chromatic aberration, RGB split, scanlines,
              CRT curvature/flicker, film grain, pixel/JPEG/block glitch (effect-stack order)
   ▼
present (canvas)  |  export: same passes into an export-size target → VideoFrame → VideoEncoder,
                     or readback (only for text export / PNG / readback-based formats)
```

- **CellBuffer** is the central data structure (cols × rows). Text/ANSI/HTML/BBCode export, paint mode,
  layers and text overlays all work on it. It is read back to the CPU **only** on text export.
- **Glyph atlas**: glyphs rasterized once per (font, size, weight, charset) with OffscreenCanvas 2D,
  ink coverage measured at build time (one-time CPU work, not per frame), uploaded as a GPU texture.
  Re-rasterized at export size for crisp 4K/8K output.
- **Timings**: WebGPU `timestamp-query` per pass; WebGL2 `EXT_disjoint_timer_query_webgl2` when present;
  CPU `performance.now()` around submission. Benchmark mode renders uncapped (not rAF-bound) and waits for
  `onSubmittedWorkDone`, so results are not limited by monitor refresh rate.
- **Adapter**: `requestAdapter({ powerPreference: "high-performance" })`; adapter info (vendor/architecture/
  device/description) shown in the performance panel. Override "prefer integrated GPU" for testing.
- **Threading**: GPU command submission runs on the main thread (cheap, and `importExternalTexture` needs the
  video element there). Heavy CPU work (decoders, exact error diffusion, GIF encoding, ZIP, segmentation
  pre/post-processing fallbacks) runs in Web Workers. Re-evaluate OffscreenCanvas-in-worker if UI jank shows up.

### 1.3 Settings model

One JSON-serializable `ProjectSettings` object (versioned, with migrations) = what a preset stores:
`source`, `subject`, `characters`, `adjustments` (incl. `intensity`), `dither`, `color`, `background`,
`animation`, `effects[]` (ordered stack), `layers[]`, `export`. Zustand holds it; history snapshots are
coalesced per slider drag; the engine reads a frozen snapshot each frame (no React re-render per frame).

### 1.4 Key libraries (all local, bundled; no CDN at runtime except optional model download)

| Purpose | Library | License |
|---|---|---|
| UI / state | React 19, Zustand 5 (+ zundo-style history) | MIT |
| Build / test | Vite 8, TypeScript 6.0 strict, Vitest 5, ESLint 10 + typescript-eslint, Prettier | MIT/Apache |
| Video demux/mux | mediabunny (WebCodecs demux + MP4/WebM mux) | MPL-2.0 |
| GIF encode | gifenc | MIT |
| ZIP | fflate | MIT |
| TIFF / PSD / HEIC | utif2 / ag-psd / libheif-js (wasm) | MIT / MIT / LGPL-3.0 (separate wasm) |
| EXIF | exifr | MIT |
| Fonts | @fontsource (JetBrains Mono, IBM Plex Mono, Fira Code, VT323, Press Start 2P) | OFL-1.1 |
| SVG paths / font upload | opentype.js | MIT |
| FIGlet banners | figlet | MIT |
| Segmentation | onnxruntime-web (WebGPU EP) with permissive models (e.g. MODNet/ISNet/BiRefNet-lite); MediaPipe selfie segmenter for real-time people | MIT / Apache-2.0 |

Avoid: `@imgly/background-removal` (AGPL-3.0) and non-commercial models (RMBG-1.4/2.0) as defaults.

---

## 2. Folder structure

```
GLYPHFORGE/
├─ PROMPT.md · CLAUDE.md · PLAN.md · README.md
├─ docs/                DECISIONS.md · BENCHMARKS.md
├─ reference/           4 target looks (test images only, never shipped)
├─ scripts/             gen-test-media (ffmpeg test videos), helpers
├─ test-media/          generated test clips (large/ is git-ignored)
├─ public/              static assets (blue-noise texture, icons)
├─ src/
│  ├─ main.tsx · App.tsx
│  ├─ i18n/             en.ts (ALL UI strings) · index.ts (t() helper)
│  ├─ core/             pure TS, no DOM — unit tested
│  │  ├─ settings/      schema, defaults, migrations, validation
│  │  ├─ charsets/      presets, custom, density sort, braille/half-block math
│  │  ├─ mapping/       luminance, intensity macro, density cutoff, curves
│  │  ├─ dither/        CPU exact error diffusion + ordered matrices
│  │  ├─ color/         color spaces, gradient maps, palettes, quantization, extraction
│  │  ├─ text-export/   plain, ANSI 24-bit/256, HTML, BBCode, counters/limits
│  │  └─ presets/       built-in looks, (de)serialization
│  ├─ gpu/
│  │  ├─ backend.ts     RenderBackend interface, capabilities, timings
│  │  ├─ detect.ts      WebGPU → WebGL2 → CPU selection, adapter info
│  │  ├─ webgpu/        device, passes, buffers, timestamp queries
│  │  ├─ webgl2/        programs, ping-pong targets, timer queries
│  │  ├─ cpu/           worker-based fallback + Canvas2D raster
│  │  └─ shaders/       *.wgsl and *.glsl — one effect per file
│  ├─ render/           glyph atlas, cell geometry, layout/aspect math
│  ├─ engine/           frame clock, timeline, scheduler, export runner
│  ├─ media/            sources (image/GIF/video/webcam/synthetic), decoders/
│  ├─ mask/             AI segmentation, luma/color/alpha keys, refine, brush
│  ├─ export/           image, SVG, GIF, MP4/WebM, ZIP, JSON frames, terminal players
│  ├─ platform/         adapter.ts · web.ts · tauri.ts (desktop)
│  ├─ state/            store, history, persistence, share-url
│  ├─ workers/          worker entry points
│  ├─ bench/            benchmark suite + report formatter
│  └─ ui/               components/, panels/, canvas/, theme/
└─ src-tauri/           desktop shell (only if/when needed — Milestone 12)
```

---

## 3. Milestones

| # | Milestone | Delivers | Status |
|---|---|---|---|
| M0 | Kickoff | env check, git, PLAN.md, scaffold (Vite/React/TS/Vitest/ESLint/Prettier) | ✅ |
| **M1** | **GPU performance prototype + decision gate** | WebGPU + WebGL2 core pipeline (prepare → cells → glyph atlas → bloom), matrix rain on GPU, sources: image / video / webcam (4K request) / synthetic 4K, braille mode, performance panel (backend, GPU name, FPS, per-stage GPU timings), built-in benchmark, 4K hardware video export (WebCodecs + mediabunny). Measure Chrome/Edge/Firefox on Windows (RTX 5070 Ti + AMD iGPU) and Linux. **Decide web vs. Tauri**, log in DECISIONS/BENCHMARKS. | ✅ Windows (decision: web, provisional) — Linux + iGPU numbers pending |
| M2 | App shell & UX foundation | layout (top bar, left sections, canvas zoom/pan/fit/100 %, right effect stack), slider component, theme, i18n, store + undo/redo, autosave, share URL, shortcuts overlay, onboarding, DnD hint | ☐ |
| M3 | Input | all image formats (incl. animated GIF, TIFF, HEIC, PSD, SVG, ICO), video with timeline, webcam, paste, URL, EXIF, huge images, errors | ☐ |
| M4 | Characters & fonts | all charset presets, custom, density auto-sort, words mode, edge-aware, charset mixing, invert, fonts (bundled + upload, weight, spacing, line height, aspect) | ☐ |
| M5 | Adjustments, Intensity, dithering | all adjustments incl. CLAHE, Intensity macro, all dithering (GPU + exact CPU), before/after split | ☐ |
| M6 | Color, background, post effects | color modes, highlight/mid/shadow pickers + eyedropper, palette presets/extraction/IO, background designer, all post effects | ☐ |
| M7 | Animation | full matrix rain controls, gradient flow, all stackable modes, mic beat, timeline, seamless loop | ☐ |
| M8 | Subject only | AI background removal (lazy model + progress, per-frame for video), keys, alpha, refinement, brush, auto-crop, background-area options | ☐ |
| M9 | Export | text panel (all options, counters), ANSI/HTML/BBCode, PNG/JPG/WEBP/SVG, GIF/MP4/WebM/PNG-ZIP/JSON, terminal players, social size presets | ☐ |
| M10 | Presets & polish | 20+ presets incl. 4 reference looks, thumbnails, save/import/export, randomize + locks, responsive, accessibility pass | ☐ |
| M11 | Extra features (§10) | layers, paint mode, FIGlet banner, batch ZIP, webcam live mode, snapshot gallery, region settings, 4-way compare | ☐ |
| M12 | Desktop build (Tauri 2) | Windows .exe/.msi, Linux .deb/AppImage; native fallbacks where the webview is too slow / lacks WebGPU | ◐ shell started early (window, native save, icons, installers, CI build) — native wgpu/FFmpeg open |
| M13 | Final verification & report | /verify pass, README (setup, features, shortcuts), final report with benchmark numbers | ☐ |

### M1 detailed scope (performance prototype)
- [x] Scaffold: Vite 8 + React 19 + TS 6 strict + Vitest + ESLint + Prettier, `npm run build/test/lint` green
- [x] Backend detection WebGPU → WebGL2 (CPU fallback → M2), `powerPreference: "high-performance"`, adapter info
- [x] WebGPU pipeline: prepare (scale + basic adjustments + luminance) → cell pass (ramp lookup, mono/original color) → glyph-atlas raster → bloom → present
- [x] Braille (2×4) and half-block (1×2) sub-cell modes in the cell pass
- [x] Matrix rain: compute-updated stream state, head color, trail fade, mutation, settle-into-image
- [x] Zero-copy video/webcam via `importExternalTexture` (verified 4K60 H.264, 0 dropped frames)
- [ ] `requestVideoFrameCallback` to skip `prepare` when the video has no new frame (optimization → M3)
- [x] Synthetic 4K/1080p animated test source (no webcam needed) + ffmpeg-generated test clips
- [x] WebGL2 implementation of the same passes
- [x] Performance panel: backend, GPU name, FPS, per-stage GPU ms (timestamp queries), resolution
- [x] Benchmark button: suite (1080p image @200 cols, 1080p/4K video @160/240 cols, braille, rain+glow on/off), uncapped timing, Markdown/JSON report
- [x] 4K export: GPU render at 3840×2160 → VideoFrame → VideoEncoder (`prefer-hardware`, H.264/VP9/AV1 probe) → mediabunny MP4/WebM; export speed (× real-time) measured
- [x] Unit tests: luminance mapping, ramp lookup (density sort → M4)
- [x] Results in docs/BENCHMARKS.md for Chrome, Edge, Firefox (Windows, RTX 5070 Ti, WebGPU + WebGL2)
- [ ] Linux numbers from Daniel (docs/TESTING-LINUX.md) and AMD iGPU numbers (needs Windows graphics setting "Power saving" for Chrome)
- [ ] Real 4K webcam test (needs camera permission on Daniel's machine)
- [x] Decision logged in docs/DECISIONS.md (provisional until the Linux numbers are in)

---

## 4. Feature checklist (1:1 with PROMPT.md)

### §0 Working rules
- [ ] 0.1 PLAN.md with architecture, folders, milestones, checklist (M0) ✅ written — tick after M1 review
- [ ] 0.2 Each milestone run + tested in browser before moving on (all)
- [ ] 0.3 Extras logged under "Extra features" (all)
- [ ] 0.4 Entire UI in English; all strings in `src/i18n/en.ts` (M2, enforced throughout)
- [ ] 0.5 All 4 reference looks reproducible with presets (M10)

### §1 Tech stack
- [ ] 1.1 Vite + TypeScript strict + React (M0)
- [ ] 1.2 Zustand state with undo/redo history (M2)
- [x] 1.3 GPU-first rendering & processing; CPU only as fallback (M1)
- [ ] 1.4 Remaining CPU work in Web Workers / OffscreenCanvas; UI never freezes (M1–M9)
- [ ] 1.5 100 % local: no backend, no uploads, no tracking (all; verified M13)
- [ ] 1.6 Platform-agnostic core; file I/O via `src/platform` adapter (M2) — adapter ✓ for saving (web download / desktop native dialog); file open + clipboard follow in M2/M3

### §1A GPU performance
- [x] 1A.1 WebGPU primary backend with WGSL compute shaders (M1)
- [x] 1A.2 GPU: scaling (M1)
- [ ] 1A.3 GPU: color adjustments (M1 basic, M5 full)
- [x] 1A.4 GPU: luminance (M1)
- [ ] 1A.5 GPU: levels / gamma (M5)
- [ ] 1A.6 GPU: Sobel edge detection (M4)
- [ ] 1A.7 GPU: blur / sharpen (M5)
- [ ] 1A.8 GPU: ordered / Bayer / blue-noise dithering (M5)
- [ ] 1A.9 GPU: mask application (M8)
- [x] 1A.10 GPU: cell averaging (M1)
- [x] 1A.11 GPU: character selection (M1)
- [x] 1A.12 GPU: glyph-atlas rendering (M1)
- [x] 1A.13 GPU: glow / bloom (M1)
- [ ] 1A.14 GPU: CRT / glitch post effects (M6)
- [x] 1A.15 GPU: matrix rain simulation with stream state in GPU buffers (M1)
- [ ] 1A.16 Error diffusion: GPU wavefront variant + exact CPU worker version as option (M5)
- [ ] 1A.17 WebGL2 fallback with the same features (M1 core, each later milestone keeps parity) — M1 core ✓ verified
- [ ] 1A.18 Canvas2D as last-resort fallback (M2)
- [x] 1A.19 `powerPreference: "high-performance"` (M1)
- [x] 1A.20 Zero-copy video path (WebCodecs / importExternalTexture); no CPU readback in live loop; readback only for text export (M1)
- [ ] 1A.21 AI background removal on GPU (ORT WebGPU EP / transformers.js), per frame for video/webcam if possible (M8)
- [ ] 1A.22 Hardware video export: VideoEncoder `prefer-hardware`, H.264 / VP9 / AV1 (M1 prototype, M9 full) — M1 prototype ✓ (H.264 + AV1 hardware, 4K60 2.2–2.4× real time)
- [ ] 1A.23 Full-res export rendering on GPU (8K images, 4K video) (M1 video, M9 images) — 4K video ✓
- [x] 1A.24 Performance panel: GPU name + backend (WebGPU/WebGL2/CPU) (M1)
- [x] 1A.25 Performance panel: FPS + frame time per pipeline stage (GPU timestamp queries) (M1)
- [ ] 1A.26 Performance panel: VRAM-friendly quality setting (M2)
- [x] 1A.27 Performance panel: built-in benchmark button (M1)

### §1B Decision gate & desktop
- [ ] 1B.1 Milestone 1 prototype: GPU pipeline + matrix rain + live webcam 4K source → 240 columns + 4K video export (M1) — all ✓ except a real 4K webcam test (needs Daniel's camera permission; synthetic 4K source used)
- [ ] 1B.2 Measured in Chrome/Edge and Firefox on Windows and Linux (M1) — Windows ✓, Linux pending (docs/TESTING-LINUX.md)
- [x] 1B.3 Decision web vs. desktop recorded with numbers (DECISIONS.md + BENCHMARKS.md) (M1)
- [ ] 1B.4 Tauri 2 desktop app for Windows + Linux (bonus if web passes, only target if not) (M12) — Windows ✓ verified (WebView2 + WebGPU, benchmark, 4K export, native save, text copy); Linux build via GitHub Actions not yet run/tested
- [ ] 1B.5 Desktop: move what the webview can't do to Rust (wgpu, FFmpeg HW encoders NVENC/AMF/QSV/VAAPI, native dialogs, DnD, multi-core batch) as needed (M12)
- [ ] 1B.6 Linux WebKitGTK without WebGPU → render path via native wgpu (M12)
- [ ] 1B.7 Installers: Windows .exe/.msi, Linux .deb + AppImage (M12) — Windows .exe (2.3 MB) + .msi (2.8 MB) ✓ built, .exe install verified; Linux .deb/AppImage via CI pending
- [x] 1B.8 Vitest unit tests: luminance mapping (M1)
- [ ] 1B.9 Vitest unit tests: charset sorting (M4)
- [ ] 1B.10 Vitest unit tests: dithering (M5)
- [ ] 1B.11 Vitest unit tests: text export (M9)
- [ ] 1B.12 Clean, documented code (all)
- [ ] 1B.13 README.md with setup, features, keyboard shortcuts (M13)

### §2 Input
- [ ] 2.1 Drag & drop anywhere (M3)
- [ ] 2.2 File picker (M3)
- [ ] 2.3 Paste from clipboard (Ctrl+V) (M3)
- [ ] 2.4 Webcam live (M1 prototype, M3 full)
- [ ] 2.5 Image from URL, graceful CORS errors (M3)
- [ ] 2.6 PNG, JPG/JPEG, WEBP, AVIF (M3)
- [ ] 2.7 GIF — animated GIFs stay animated (M3)
- [ ] 2.8 BMP, ICO, SVG (M3)
- [ ] 2.9 TIFF (UTIF) (M3)
- [ ] 2.10 HEIC / HEIF (M3)
- [ ] 2.11 PSD flattened (ag-psd) (M3)
- [ ] 2.12 Video MP4 / WebM / MOV, live frame by frame with timeline (M1 prototype, M3 full) — M1 prototype ✓ (MP4 H.264 1080p/4K)
- [ ] 2.13 EXIF orientation respected (M3)
- [ ] 2.14 Huge images: downscaled preview, full quality on export (M3)
- [ ] 2.15 Clear error message for unsupported files (M3)

### §3 Subject only
- [ ] 3.1 AI background removal in browser; lazy-loaded model with download progress (M8)
- [ ] 3.2 Luminance key (M8)
- [ ] 3.3 Color key with eyedropper + tolerance (M8)
- [ ] 3.4 Alpha channel of transparent PNGs (M8)
- [ ] 3.5 Mask refinement: feather (M8)
- [ ] 3.6 Mask refinement: grow / shrink (M8)
- [ ] 3.7 Mask refinement: invert (M8)
- [ ] 3.8 Manual mask brush (add / erase) (M8)
- [ ] 3.9 Auto-crop to subject (bounding box + padding) (M8)
- [ ] 3.10 Background area: empty (spaces) (M8)
- [ ] 3.11 Background area: different charset (M8)
- [ ] 3.12 Background area: dimmed (M8)
- [ ] 3.13 Background area: separate color (M8)
- [ ] 3.14 Background area: animated matrix rain behind the subject (M8)

### §4 Character sets & fonts
- [x] 4.1 Preset: Standard ramp (M1)
- [ ] 4.2 Preset: Detailed (70 chars) (M4)
- [ ] 4.3 Preset: Simple (10 chars) (M4)
- [ ] 4.4 Preset: Letters only (M4)
- [ ] 4.5 Preset: Numbers only (M4)
- [ ] 4.6 Preset: Symbols only (M4)
- [ ] 4.7 Preset: Binary (0 1) (M4)
- [ ] 4.8 Preset: Hex (M4)
- [ ] 4.9 Preset: Blocks ░▒▓█ (M4)
- [ ] 4.10 Preset: Half-blocks ▀▄ (doubles vertical resolution) (M1 math, M4 UI) — M1 math ✓
- [x] 4.11 Preset: Braille ⠁…⣿ 2×4 sub-pixel (M1)
- [ ] 4.12 Preset: Box drawing (M4)
- [ ] 4.13 Preset: Katakana (Matrix style) (M1 for rain, M4 preset)
- [ ] 4.14 Preset: Dots / Stipple · • ● (reference 1 look) (M4)
- [ ] 4.15 Preset: Slashes & lines (M4)
- [ ] 4.16 Custom charset, any Unicode (M4)
- [ ] 4.17 Auto-sort by measured ink density in the selected font + "keep my order" toggle (M4)
- [ ] 4.18 Fill with text / words mode (brightness → color/opacity or letter selection) (M4)
- [ ] 4.19 Edge-aware mode: Sobel, directional chars / \ | - _ by angle, threshold, mix (M4)
- [ ] 4.20 Mix multiple charsets (M4)
- [ ] 4.21 Invert ramp toggle (M4)
- [ ] 4.22 Bundled monospace fonts: JetBrains Mono, IBM Plex Mono, Fira Code, VT323, Press Start 2P (M4)
- [ ] 4.23 Upload own font (TTF / OTF / WOFF) (M4)
- [ ] 4.24 Font weight (M4)
- [ ] 4.25 Character spacing (M4)
- [ ] 4.26 Line height (M4)
- [ ] 4.27 Auto aspect-ratio correction for non-square cells (M1 basic, M4 full) — M1 basic ✓

### §5 Adjustments & Intensity
- [ ] 5.1 Master "Intensity" slider 0–200 %, prominent at top (M5)
- [ ] 5.2 Intensity drives mapping contrast + character density + glow strength together (M5)
- [ ] 5.3 Intensity tooltip documents exactly what it does (M5)
- [x] 5.4 Resolution (columns / cell size) (M1)
- [x] 5.5 Brightness (M1)
- [x] 5.6 Contrast (M1)
- [ ] 5.7 Gamma (M5)
- [ ] 5.8 Exposure (M5)
- [ ] 5.9 Levels (black / white point) (M5)
- [ ] 5.10 Threshold (M5)
- [ ] 5.11 Saturation (M5)
- [ ] 5.12 Sharpen (M5)
- [ ] 5.13 Blur (M5)
- [ ] 5.14 Noise (M5)
- [ ] 5.15 Edge strength (M5)
- [ ] 5.16 Density cutoff (scattered look) (M5)
- [ ] 5.17 Detail / local contrast (CLAHE) (M5)
- [ ] 5.18 Dithering: none (M5)
- [ ] 5.19 Dithering: Floyd–Steinberg (M5)
- [ ] 5.20 Dithering: Atkinson (M5)
- [ ] 5.21 Dithering: Jarvis–Judice–Ninke (M5)
- [ ] 5.22 Dithering: Stucki (M5)
- [ ] 5.23 Dithering: Sierra (M5)
- [ ] 5.24 Dithering: Burkes (M5)
- [ ] 5.25 Dithering: Bayer 2×2 / 4×4 / 8×8 (M5)
- [ ] 5.26 Dithering: blue noise (M5)
- [ ] 5.27 Dithering strength slider (M5)
- [ ] 5.28 Before/after split-view slider over the canvas (M5)

### §6 Color, palettes, background, post effects
- [x] 6.1 Color mode: monochrome (M1)
- [x] 6.2 Color mode: original image colors per character (M1)
- [ ] 6.3 Color mode: gradient map (M6)
- [ ] 6.4 Color mode: duotone (M6)
- [ ] 6.5 Color mode: tritone (M6)
- [ ] 6.6 Color mode: palette quantization (M6)
- [ ] 6.7 Color mode: rainbow / hue-by-position (M6)
- [ ] 6.8 Explicit highlight / midtone / shadow color pickers + hex input + eyedropper from image (M6)
- [ ] 6.9 Adjustable range for what counts as highlight (M6)
- [ ] 6.10 Palette presets: Matrix green, Amber CRT, IBM blue, Gameboy, Cyberpunk, Phosphor white glow, Paper, Vaporwave, Fire, Ice (M6)
- [ ] 6.11 Auto palette extraction from the source image (M6)
- [ ] 6.12 Save / import / export own palettes (M6)
- [ ] 6.13 Background: solid color (M1 basic, M6)
- [ ] 6.14 Background: transparent (M6)
- [ ] 6.15 Background: linear / radial gradient (M6)
- [ ] 6.16 Background: original image with opacity + blur (M6)
- [ ] 6.17 Background: custom image (M6)
- [ ] 6.18 Background: noise / grain (M6)
- [ ] 6.19 Background: scanlines (M6)
- [ ] 6.20 Background: vignette (M6)
- [ ] 6.21 Background: CRT curvature (M6)
- [ ] 6.22 Background: animated matrix rain (M7)
- [x] 6.23 Post: glow / bloom with strength, radius, threshold (M1)
- [ ] 6.24 Post: chromatic aberration (M6)
- [ ] 6.25 Post: RGB split (M6)
- [ ] 6.26 Post: scanlines (M6)
- [ ] 6.27 Post: CRT flicker (M6)
- [ ] 6.28 Post: film grain (M6)
- [ ] 6.29 Post: pixel / JPEG glitch (+ block displacement for reference 3) (M6)

### §7 Animation
- [x] 7.1 Matrix rain: falling streams, bright head (own color), fading trail in gradient color (M1)
- [ ] 7.2 Rain reveals the image: inside the subject glyphs settle / stay brighter (M1 basic, M8 with mask) — M1 basic ✓
- [x] 7.3 Rain controls: speed, stream density, trail length, mutation rate (M1)
- [ ] 7.4 Rain controls: head color, trail color gradient (M7)
- [ ] 7.5 Rain controls: direction down / up / left / right (M7)
- [x] 7.6 Rain controls: "settle into image" amount (M1)
- [ ] 7.7 Color gradient flow: directions, speed, wave shape, loop (M7)
- [ ] 7.8 Decode / scramble reveal (M7)
- [ ] 7.9 Typewriter (M7)
- [ ] 7.10 Scanline sweep (M7)
- [ ] 7.11 Glitch bursts (M7)
- [ ] 7.12 Flicker (M7)
- [ ] 7.13 Breathing glow (M7)
- [ ] 7.14 Wave distortion (M7)
- [ ] 7.15 Character jitter (temporal dither) (M7)
- [ ] 7.16 Noise drift (M7)
- [ ] 7.17 Pulse to beat (optional microphone-reactive) (M7)
- [ ] 7.18 Animation modes are stackable (M7)
- [ ] 7.19 Animated sources (GIF, video, webcam) render live with all effects (M3/M7)
- [ ] 7.20 Timeline: play/pause, loop length, FPS (M7)
- [ ] 7.21 Seamless loop option for exports (M7)

### §8 Export
- [ ] 8.1 Text panel: selectable plain text in a monospace box (M9)
- [ ] 8.2 Big "Copy to clipboard" button (M9)
- [ ] 8.3 Download .txt (M9)
- [ ] 8.4 Pastes correctly anywhere (editor, Discord, terminal) (M9)
- [ ] 8.5 Option: trim trailing spaces (M9)
- [ ] 8.6 Option: line endings LF / CRLF (M9)
- [ ] 8.7 Option: replace spaces with U+2800 / NBSP (M9)
- [ ] 8.8 Option: wrap in Markdown / Discord code block (M9)
- [ ] 8.9 Option: max width (M9)
- [ ] 8.10 Live character counter with warnings (Discord 2000, X/Twitter, TikTok/Instagram comments) (M9)
- [ ] 8.11 ANSI 24-bit (M9)
- [ ] 8.12 ANSI 256-color (M9)
- [ ] 8.13 HTML (colored spans, self-contained file) (M9)
- [ ] 8.14 BBCode (M9)
- [ ] 8.15 PNG with scale 1×–8× and transparent background option (M9)
- [ ] 8.16 JPG (M9)
- [ ] 8.17 WEBP (M9)
- [ ] 8.18 SVG — real text or vector paths (M9)
- [ ] 8.19 GIF animation (M9)
- [ ] 8.20 MP4 (WebCodecs + muxer) (M1 prototype, M9) — M1 prototype ✓
- [ ] 8.21 WebM (WebCodecs + muxer) (M9)
- [ ] 8.22 MediaRecorder fallback (M9)
- [ ] 8.23 PNG sequence (ZIP) (M9)
- [ ] 8.24 JSON frames file (M9)
- [ ] 8.25 Terminal player: Python script (M9)
- [ ] 8.26 Terminal player: Bash script (M9)
- [ ] 8.27 Size presets: 9:16 1080×1920, YouTube 16:9, Square 1:1, LinkedIn 4:5, Wallpaper 4K (M9)

### §9 UI / UX
- [ ] 9.1 Dark, technical, modern look with its own identity (M2)
- [ ] 9.2 Optional light theme (M2)
- [ ] 9.3 Top bar: file, undo/redo, presets, export (M2)
- [ ] 9.4 Left panel collapsible sections: Source, Subject, Characters, Adjustments, Color, Background, Animation, Effects (M2)
- [ ] 9.5 Center canvas: zoom & pan, Fit and 100 % buttons (M2)
- [ ] 9.6 Right panel Effect stack: add, reorder by drag, toggle, duplicate (M2)
- [ ] 9.7 Slider: double-click to reset (M2)
- [ ] 9.8 Slider: number input (M2)
- [ ] 9.9 Slider: keyboard fine-tuning (M2)
- [ ] 9.10 Slider: tooltip explaining it (M2)
- [ ] 9.11 20+ built-in presets incl. the 4 reference looks (M10)
- [ ] 9.12 Save own presets (M10)
- [ ] 9.13 Import / export presets as JSON (M10)
- [ ] 9.14 Preset thumbnails (M10)
- [ ] 9.15 Randomize button with lock icons (M10)
- [ ] 9.16 Undo / redo (Ctrl+Z / Ctrl+Shift+Z) (M2)
- [ ] 9.17 Autosave session (localStorage / IndexedDB) (M2)
- [ ] 9.18 Share settings via URL (M2)
- [ ] 9.19 Keyboard shortcuts overlay (`?`) (M2)
- [x] 9.20 FPS / performance indicator (M1)
- [ ] 9.21 Onboarding hints on first visit (M2)
- [ ] 9.22 Drag-and-drop hint on empty canvas (M2)
- [ ] 9.23 Fully responsive (tablet usable) (M10)
- [ ] 9.24 Accessible: focus states, aria labels, contrast (M10)

### §10 Extra features (required list)
- [ ] 10.1 Layers: multiple ASCII layers, own charset/colors, blend modes, own mask (M11)
- [ ] 10.2 ASCII paint mode: draw / erase / pick char & color (M11)
- [ ] 10.3 Text/banner tool with FIGlet fonts (M11)
- [ ] 10.4 Batch processing: many images, one preset, ZIP download (M11)
- [ ] 10.5 Webcam live mode: fullscreen, snapshot, record (M11)
- [ ] 10.6 History gallery of session snapshots (M11)
- [ ] 10.7 Region-based settings (e.g. more detail on the face) (M11)
- [ ] 10.8 Compare up to 4 presets side by side (M11)

### §11 Acceptance criteria
- [ ] 11.1 GPU path active by default; performance panel proves it (backend + GPU name)
- [ ] 11.2 1920×1080 image → ASCII in < 100 ms at 200 columns (dedicated GPU)
- [ ] 11.3 Webcam / 1080p video, all effects incl. glow + rain: ≥ 60 FPS at 240 columns (mid-range dGPU)
- [ ] 11.4 Same: ≥ 30 FPS on integrated graphics
- [ ] 11.5 4K video export ≥ real-time with hardware encoding
- [ ] 11.6 Braille mode ≥ 30 FPS live
- [ ] 11.7 All features present and verified in the browser
- [ ] 11.8 Text export pastes correctly into text editor, Discord, terminal
- [ ] 11.9 No console errors, no UI freezes, graceful errors for bad files
- [ ] 11.10 `npm run build` → working static build; Tauri installers if desktop; `npm test` passes
- [ ] 11.11 Final report: decision + numbers, done, extras, limitations, deploy/install

---

## 5. Test setup
- Hardware (Daniel, Windows 11): Ryzen 7 9800X3D, 32 GB RAM, **RTX 5070 Ti 16 GB** (all 3 monitors via DisplayPort: 2560×1440 @ 240 Hz, 2560×1440 @ 60 Hz, 1920×1080 @ 60 Hz) + **AMD Radeon iGPU** (no display attached — usable as "integrated graphics" test target via low-power adapter preference). Linux Mint Debian Edition (same machine / separate tests by Daniel).
- Browsers on Windows: Chrome 159, Edge 159, Firefox 162.
- Test media: the 4 reference images; `scripts/gen-test-media` uses the installed ffmpeg to make 1080p and 4K clips (H.264/VP9) into `test-media/`.
- FPS from `requestAnimationFrame` is capped by the monitor refresh rate (60 or 240 Hz) → the benchmark also reports uncapped GPU frame time.

---

## 6. Extra features (beyond the spec)
- [ ] E1 "Squares / pixels" charset (▪ ■ ◼ █) for the white-square look of reference 3
- [ ] E2 Text overlay lines with mirror/flip (reference 3's mirrored log lines), part of the banner tool
- [x] E3 Uncapped GPU benchmark mode (not limited by monitor refresh) + copyable Markdown results row
- [ ] E4 "Prefer integrated GPU" switch to test iGPU performance on dual-GPU machines — UI exists (GPU preference); Chrome/Edge on Windows ignore it (one GPU per browser, chosen by Windows), works where the browser honors `powerPreference`
- [x] E5 Procedural braille / dot rendering (crisp dots independent of font coverage)
- [ ] E6 Seeded randomness → reproducible animations and exports
- [ ] E7 Command palette (Ctrl+K) for every action and preset
- [ ] E8 Self-contained animated HTML export (plays the ASCII animation in any browser)
- [ ] E9 Offline install as PWA (service worker), fits "100 % local"
- [ ] E10 Copy rendered image to clipboard
- [ ] E11 Audio-file reactive mode (beat from a loaded track, not only microphone)
- [x] E12 Unattended benchmark `/?bench=auto` (dev only) — results saved to `bench-results/` by the dev server, for browsers/machines without test automation
- [x] E13 ffmpeg test-clip generator `npm run gen:test-media` (1080p/4K, 30/60 fps, H.264 + VP9)
- [x] E14 Desktop app started early (Tauri 2 shell, app icon, native "Save as", Windows installers) + runtime shown in the Performance panel
- [ ] E15 GitHub Actions: CI checks + Windows/Linux installer builds on demand / on tags (written; runs once the repo is on GitHub)
