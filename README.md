# GLYPHFORGE

GPU-accelerated ASCII art studio: turns images, videos and a live webcam into ASCII art with
cmatrix-style rain, glow and (later) colour-gradient animation, and exports text and video.

**100 % local.** No backend, no telemetry, no uploads: your images never leave your computer.

> **Status: Milestone 1 of 13 (performance prototype).** The GPU pipeline, matrix rain, braille
> mode, performance panel, benchmark, 4K hardware video export and text copy work. Most studio
> features (colour pickers, presets, subject-only mode, all export formats …) are still to come;
> see [PLAN.md](PLAN.md).

## Runs as

| | Browser | Desktop app (Tauri 2) |
|---|---|---|
| Windows | Chrome / Edge (WebGPU), Firefox | `.exe` / `.msi` installer, runs in WebView2 (Chromium) with the same WebGPU path as Edge |
| Linux | Chrome (WebGPU or WebGL2), Firefox | `.deb` / AppImage, runs in WebKitGTK: **WebGL2 only and no hardware video export yet** (native `wgpu` + FFmpeg are planned, Milestone 12) |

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

GitHub builds the installers for you: **Actions → "Desktop app" → Run workflow**, then
download `glyphforge-Windows` / `glyphforge-Linux` from the finished run (about 10 minutes). Pushing a tag such as
`v0.1.0` also creates a *draft* release with the installers attached.

### Build it yourself

One-time setup:

- **Windows:** [Rust](https://rustup.rs) (`winget install Rustlang.Rustup`) and the
  Visual Studio Build Tools with the "Desktop development with C++" workload
  (`winget install Microsoft.VisualStudio.2022.BuildTools`, then select that workload in the
  installer). WebView2 is already part of Windows 11.
- **Linux Mint / Debian / Ubuntu:**
  ```bash
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev librsvg2-dev patchelf
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
  ```

Then:

```bash
npm run tauri:dev     # app window with hot reload (first start compiles Rust, takes a few minutes)
npm run tauri:build   # installers → src-tauri/target/release/bundle/
```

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
to `bench-results/` ([docs/TESTING-LINUX.md](docs/TESTING-LINUX.md)).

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
docs/           decisions, benchmarks, Linux test guide
```

Specification: [PROMPT.md](PROMPT.md) · plan and checklist: [PLAN.md](PLAN.md) ·
decisions: [docs/DECISIONS.md](docs/DECISIONS.md).
