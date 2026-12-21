# GLYPHFORGE

GPU-accelerated ASCII art studio: turns images, videos and a live webcam into ASCII art with
cmatrix-style rain, glow, colour gradients and gradient-flow animation, and exports text, images
and video.

**100 % local.** No backend, no telemetry, no uploads: your images never leave your computer.

![GLYPHFORGE with the "Neon dither" preset](docs/screenshots/neon-dither.png)

| Glowing figure (subject only) | Ink on paper | Matrix rain |
| --- | --- | --- |
| ![Glowing figure preset](docs/screenshots/glowing-figure.png) | ![Ink on paper preset](docs/screenshots/ink-on-paper.png) | ![Matrix rain preset](docs/screenshots/matrix-rain.png) |

## Get the app

| You want | Do this |
| --- | --- |
| **Windows: just use it** | Open the [Releases](../../releases) page, download `GLYPHFORGE_x.y.z_x64-setup.exe`, run it. |
| **Windows: portable** | In the same release, download `GLYPHFORGE.exe` and double-click it. |
| **Linux** | In the same release, download the `.AppImage` (`chmod +x`, then run it) or the `.deb` (`sudo apt install ./file.deb`). See [docs/LINUX.md](docs/LINUX.md). |
| **Build it yourself** | Install Node.js 22+ and Rust (see [Build it yourself](#build-it-yourself)), then double-click **`build-app.bat`** (Windows) or run **`./build-app.sh`** (Linux). Both collect the finished app in the folder **`GLYPHFORGE-App`**. |
| **Try it in the browser** | Install Node.js 22+, then double-click **`start-browser.bat`** (Windows) or run **`./start-browser.sh`** (Linux). Use Chrome or Edge for WebGPU. |

## Features

- **Inputs:** images (PNG, JPEG, WebP, AVIF, BMP, ICO, SVG, TIFF, PSD; animated GIF / WebP / APNG
  keep moving), videos (MP4, WebM, MOV, MKV — H.264, HEVC, VP9, AV1), webcam; open, drag & drop or
  paste.
- **Looks:** character ramps (incl. custom), braille and half-block modes, mono / original /
  3-colour gradient colours, Intensity master slider, dithering, glow, transparent background.
- **Animation:** cmatrix-style rain that settles into the image, gradient flow (direction, wave,
  speed, seamless loops).
- **Subject only:** AI person detection (runs offline on your GPU) or a brightness, colour
  (green-screen) or transparency key; background empty or dimmed.
- **Presets:** 7 built-in looks, own presets, JSON import / export.
- **Export:** text (clipboard / .txt, Discord-friendly options) and coloured text (HTML, SVG, ANSI),
  PNG up to 8K with transparency, MP4 / WebM video (also from the webcam) and animated GIF. Image
  and video export can use a social frame shape (9:16, 4:5, 1:1, 16:9).
- **Fast:** WebGPU with a WebGL2 fallback — 4K sources at 240 FPS (the screen refresh cap) on an RTX 5070 Ti, no per-frame CPU
  readback.

> **Status: release candidate** — all planned features work; see [PLAN.md](PLAN.md).
> Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Runs on Windows and Linux

- **Desktop app (Tauri 2), Windows:** `.exe` / `.msi` installer; runs in WebView2 (Chromium) with
  the same WebGPU path as Edge.
- **Desktop app (Tauri 2), Linux:** `.AppImage` / `.deb`; runs in WebKitGTK, normally with the
  WebGL2 backend and without MP4 / WebM export. For the full feature set on Linux use the browser
  version. Details: [docs/LINUX.md](docs/LINUX.md).
- **Browser:** Chrome / Edge (WebGPU), Firefox (WebGPU or WebGL2; no MP4 / WebM export, GIF works).

GPU order: WebGPU → WebGL2 → CPU (last resort). Benchmark numbers: [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

## Run it in the browser

Needs [Node.js](https://nodejs.org) 22 or newer.

```bash
npm ci          # install the exact dependency versions
npm run dev     # → http://localhost:5173 (open it in Chrome or Edge)
```

`npm run build` creates a static build in `dist/` (any static web server works; serve it with the
COOP/COEP headers from `vite.config.ts` for precise timers).

## Desktop app

### Download

Normally: [Releases](../../releases) → download `GLYPHFORGE_x.y.z_x64-setup.exe` (installer) or
`GLYPHFORGE.exe` (portable, no install).

GitHub builds these for you: **Actions → "Desktop app" → Run workflow**, then download
`glyphforge-Windows` or `glyphforge-Linux` from the finished run (about 10 minutes). Pushing a tag
such as `v1.1.0` also creates a *draft* release with `GLYPHFORGE.exe`, the Windows installers and
the Linux `.AppImage` / `.deb` attached.

### Build it yourself

**Linux:** see [docs/LINUX.md](docs/LINUX.md) (packages, then `./build-app.sh`).

**Windows** — one-time setup: [Rust](https://rustup.rs) (`winget install Rustlang.Rustup`) and the Visual
Studio Build Tools with the "Desktop development with C++" workload
(`winget install Microsoft.VisualStudio.2022.BuildTools`, then select that workload in the
installer). WebView2 is already part of Windows 11.

Then:

```bash
npm run tauri:dev     # app window with hot reload (first start compiles Rust, takes a few minutes)
npm run tauri:build   # installers → src-tauri/target/release/bundle/
```

Easier: double-click `build-app.bat` (Windows) or run `./build-app.sh` (Linux). It runs the build and copies `GLYPHFORGE.exe` and the
installers into the folder `GLYPHFORGE-App` next to it, then opens that folder.

The desktop app uses the same UI and GPU code as the browser version. Differences live in
`src/platform/` (for example native "Save as" dialogs instead of browser downloads).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check + production build → `dist/` |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` / `npm run typecheck` / `npm run format` | ESLint / TypeScript / Prettier |
| `npm run gen:test-media` | 1080p/4K test videos via the local ffmpeg → `test-media/large/` |
| `npm run tauri:dev` / `npm run tauri:build` | Desktop app (needs Rust, see above) |
| `npm run tauri:icons` | Regenerate app icons from `src-tauri/app-icon.svg` |

In dev mode, `http://localhost:5173/?bench=auto` runs the benchmark unattended and saves the result
to `bench-results/` (add `&backend=webgl2` to test the fallback).

## Project layout

```
src/core/       platform-independent logic (charsets, mapping, layout, rain, text export) + tests
src/gpu/        WebGPU and WebGL2 backends; shaders in src/gpu/shaders (*.wgsl / *.glsl)
src/engine/     render loop, frame layout
src/media/      image / video / webcam / synthetic sources
src/export/     video export (WebCodecs + mediabunny)
src/platform/   browser vs. desktop differences (file saving, …)
src/ui/         React UI; all text in src/i18n/en.ts
src-tauri/      desktop shell (Rust, Tauri 2)
docs/           decisions, benchmarks
```

Specification: [PROMPT.md](PROMPT.md) · plan and checklist: [PLAN.md](PLAN.md) ·
decisions: [docs/DECISIONS.md](docs/DECISIONS.md).

## License

MIT — see [LICENSE](LICENSE). Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
