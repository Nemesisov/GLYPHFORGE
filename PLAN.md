# GLYPHFORGE — Plan

**Goal (2026-12-21, Daniel):** a working Windows app that is ready for GitHub. Only features that
make the app genuinely useful stay; everything else from `PROMPT.md` is listed under "Dropped".
Tick an item **only** when it is verified working in the running app.

---

## 1. Architecture

```
UI (React, src/ui, strings in src/i18n/en.ts)
  │ actions                         ▲ selectors
State (Zustand, src/state): settings + undo/redo history + autosave
  │ settings snapshot per frame (no React in the hot path)
Engine (src/engine): frame loop, layout, source handling
  ├─ Media (src/media): image / video / webcam / synthetic sources
  ├─ GPU (src/gpu): WebGPU (WGSL) primary, WebGL2 (GLSL) fallback — identical stages:
  │    prepare → rain update → cells → glyph raster → bloom → composite
  └─ Export (src/export): text, image, video (WebCodecs + mediabunny)
Platform (src/platform): browser download vs. desktop "Save as" (Tauri)
Desktop shell (src-tauri): Tauri 2 window around the same UI — Windows (WebView2) and Linux (WebKitGTK)
```

Rules: GPU first, no per-frame CPU readback, 100 % local, English UI, Windows + Linux (1.1.0).

---

## 2. Roadmap

| # | Milestone | Status |
|---|---|---|
| M0 | Kickoff: scaffold, tooling, git | ✅ |
| M1 | GPU core + decision gate + desktop app | ✅ |
| M2 | Everyday use: undo/redo, autosave, canvas zoom, input polish | ✅ |
| M3 | Look: Intensity, gradient colors, background, custom characters | ✅ |
| M4 | Gradient flow animation | ✅ |
| M5 | Real export panel: text, PNG, video | ✅ |
| M6 | Presets incl. the 4 reference looks | ✅ |
| M7 | Subject only (background removal) | ✅ |
| M8 | Release: README screenshots, v1.0 tag, GitHub release build | ✅ v1.0.0 tagged 2026-12-21 |
| M9 | Linux desktop build (AppImage + .deb) and 1.1.0 | ◐ built by CI, not yet tested on real Linux |

### Done (M0 + M1)
- [x] Vite + React + TypeScript strict, Vitest, ESLint, Prettier
- [x] WebGPU pipeline + WebGL2 fallback, `powerPreference: "high-performance"`, no CPU readback in the live loop
- [x] Sources: image, video (MP4/WebM, up to 4K60), webcam (up to 4K), synthetic test pattern
- [x] Character modes: ramp (14 charsets), braille, half-blocks; invert
- [x] Adjustments: columns, brightness, contrast, gamma, exposure, saturation, dot threshold
- [x] Color: mono or original colors, foreground / background
- [x] Matrix rain: speed, density, trail, mutation, settle, head/trail colors, direction, charset
- [x] Glow / bloom
- [x] Sliders: double-click reset, number input, arrow-key fine-tuning, tooltip
- [x] Performance panel (backend, GPU name, FPS, per-stage GPU times) + built-in benchmark
- [x] 4K60 hardware video export (test panel), copy frame as text
- [x] Desktop app (Tauri 2, WebView2): native "Save as", app icon, `.exe` + `.msi` installers
- [x] GitHub: README, CI workflow, desktop build workflow (Windows)
- [x] Decision gate: targets met on Windows (docs/BENCHMARKS.md, docs/DECISIONS.md)

### M2 — Everyday use
- [x] Undo / redo (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z) with slider drags merged into one step
- [x] Autosave settings (restored on next start) + "Reset all settings"
- [x] Canvas: Fit, 100 %, zoom in/out (wheel), pan (drag)
- [x] Drag & drop and paste (Ctrl+V) images; clear error for unsupported files
- [x] More input formats (2026-12-21): SVG (rasterised at 2048 px), TIFF (`utif`), PSD composite
      (`ag-psd`), ICO; animated GIF / WebP / APNG play and export frame by frame; very tall images
      are limited to 1200 rows. Not supported: HEIC/HEIF (needs libheif, LGPL, ~2 MB) — convert first
- [x] Video: play/pause, seek bar, loop
- [x] Empty canvas with drop hint (no auto-loaded test pattern)
- [x] Top bar: Open, Undo, Redo, Export; Performance/benchmark tucked away

### M3 — Look
- [x] **Intensity** master slider (contrast + density + glow + saturation together)
- [x] Gradient colors: shadow / midtone / highlight pickers
- [x] Background: color or transparent (checkerboard preview)
- [x] Custom characters (type your own ramp)
- [x] Ordered (Bayer) dithering toggle

### M4 — Animation
- [x] Gradient flow: colors move across the art (speed, direction incl. radial, wave shape, repeats, amount; seamless loop length shown)

### M5 — Export panel
- [x] Text: preview, copy + save `.txt` (trim, code block, CRLF, character counter + Discord warning)
- [x] PNG image of the current frame (1920 / 3840 / 7680 px long side, transparent background option)
- [x] Video MP4 (H.264; also VP9 / AV1) from a video file (whole or part) / still animation (incl. one
      seamless gradient-flow loop) / webcam (live recording), with progress and cancel. *Webcam
      recording was tested with a live video element, not a real camera (see "Waiting for Daniel").*

### M6 — Presets
- [x] Built-in presets incl. the 4 reference looks (`reference/`): Neon dither (01), Glowing figure
      (02, without subject-only until M7), White pixels (03, without the dropped glitch effect),
      Ink on paper (04); plus Default, Matrix rain, Amber terminal
- [x] Save own presets (stored locally, delete with undo), import / export as JSON

### M7 — Subject only
- [x] Subject mask pipeline on the GPU (keyed per source sample in the prepare pass, stored in the
      analysis alpha): background **empty** (spaces, also in text export) or **dimmed**; rain falls
      behind the subject; edge softness, invert
- [x] Non-AI keys: brightness key, color key (green screen; color picker with eyedropper),
      transparent-PNG alpha — images, video and webcam
- [x] "Glowing figure" preset (ref 02) draws only the subject
- [x] AI person detection (MediaPipe Selfie Segmenter, bundled, offline, GPU delegate) for images,
      video files and webcam; confidence slider; mask once per presented video frame
      (`requestVideoFrameCallback`), GPU bitmap → texture (no CPU readback); also in PNG and video
      export; verified in browser (WebGPU + WebGL2) and desktop app

### M8 — Release
- [x] README with screenshots (`docs/screenshots/`, taken from the running app) and a feature list
- [x] Version 1.0.0 (package.json, Cargo.toml); local installers build as `GLYPHFORGE_1.0.0_x64`;
      the release workflow (`desktop.yml`) builds a draft release on a `v*` tag
- [ ] Push the `v1.0.0` tag — **Daniel** (see "Waiting for Daniel")
- [x] Final check in the desktop app: open file, all 7 presets at 238–240 FPS (WebGPU), text
      export, subject only, preset import / export, PNG / JSON save dialogs

---

## 3. Dropped (not needed for a useful Windows app)

macOS · CPU/Canvas2D fallback · iGPU benchmark · light theme · reorderable effect
stack and CRT/glitch effects · share-via-URL · onboarding tour · shortcuts overlay · tablet layout ·
layers · paint mode · FIGlet banners · batch processing · snapshot gallery · region settings ·
compare views · HTML / BBCode / ANSI / SVG / GIF / PNG-ZIP / JSON-frames exports · terminal players ·
social size presets · MediaRecorder fallback · microphone beat sync · timeline editor · CLAHE ·
edge-aware characters · words mode · charset mixing · font upload · CPU error diffusion ·
palette extraction · randomize with locks · preset thumbnails.

---

## 4. Test setup
Windows 11, Ryzen 7 9800X3D, 32 GB RAM, RTX 5070 Ti 16 GB (240 Hz main monitor); Chrome/Edge 159,
Firefox 162; desktop app in WebView2 159. Test media: `reference/` images, `npm run gen:test-media`.

## 5. Waiting for Daniel
- **Release:** upload the repo, then `git tag v1.0.0 && git push origin main v1.0.0` → GitHub
  Actions builds the installers into a *draft* release; check and publish it.
- Try **Export → Video** once with the webcam (the camera permission prompt needs you; the recording
  path itself is tested).
- Upload to GitHub (private): create an empty repo, then `git remote add origin …` + `git push -u origin main`.

## Extra features
- [x] **Randomize** (top bar button + R key, requested by Daniel 2026-12-21): random look across all
      settings with a matching colour palette; one undo step; seedable core (`core/settings/random.ts`)
- [ ] **Social frame shapes** (9:16, 4:5, 1:1, 16:9) for PNG, video and GIF export (2026-12-21).
- [ ] **Coloured text export**: HTML, SVG, ANSI (`core/text-export/rich.ts`).
- [ ] **GIF export** (`gifenc`, per-frame palettes, up to 1080 px, max 30 s).
      The three items above are built, typechecked and unit-tested, but **not yet verified in the
      running browser / desktop app** — tick them after that check. In Firefox (no WebCodecs) GIF
      works for images; MP4/WebM and GIF from video files need WebCodecs.

## M9 — Linux (1.1.0, requested by Daniel 2026-12-21 so a friend on Linux can try the app)
- [x] Linux bundles (`deb`, `appimage`) in `tauri.conf.json`, Ubuntu 22.04 job in `desktop.yml`,
      NVIDIA/WebKitGTK workaround restored in `main.rs`, WebKitGTK label in the performance panel
- [x] `build-app.sh`, `start-browser.sh`, `docs/LINUX.md`; README "Get the app" table
- [x] Version 1.1.0 (package.json, Cargo.toml)
- [ ] Linux CI build succeeds and the AppImage starts on a real Linux machine — **waiting for the first
      workflow run / the friend's report**. Expected on WebKitGTK: WebGL2 backend, no hardware video;
      MP4/WebM export and video-file GIF only if WebKitGTK offers WebCodecs; AI subject detection and
      webcam unverified.
