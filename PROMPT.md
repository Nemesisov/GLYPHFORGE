# Project: GLYPHFORGE — Image & Video to ASCII Art Studio (Web App)

> Working title is "GLYPHFORGE". Feel free to propose a better name, but it must NOT reference, copy or imitate "Dither Boy" (name, branding, UI layout or wording). Dither Boy is only a loose quality benchmark for depth of settings and polish. Our focus is **ASCII / text art**, and we want to beat it on that.

## 0. How you should work (read first)

- This is a large project. Effort level: maximum. Do not cut features to save time.
- Start by writing `PLAN.md`: architecture, folder structure, milestone list, and a feature checklist that maps 1:1 to every requirement in this prompt. Then implement milestone by milestone.
- After each milestone: run the dev server, test it in the browser, fix bugs, tick items in `PLAN.md`. Do not move on with broken features.
- Everything you add beyond this prompt is welcome — log it in `PLAN.md` under "Extra features".
- The **entire user interface must be in English** (labels, tooltips, menus, error messages, docs). Put all UI strings in one file (`src/i18n/en.ts`) so other languages could be added later.
- Reference images are in `/reference` (see `reference/README.md` for a description of each). Use them to understand the target aesthetics and as test images. Every one of these looks must be reproducible with presets.

## 1. Tech stack

- Vite + TypeScript (strict) + React. State: Zustand (with undo/redo history).
- Rendering & processing: **GPU first** — see section 1A. CPU paths only as fallback.
- Remaining CPU work in **Web Workers** / OffscreenCanvas so the UI never freezes.
- 100 % local. No backend, no uploads, no tracking. Images never leave the user's machine.
- Architecture must be **platform-agnostic from day one**: the core (processing pipeline, renderer, exporters) must not depend on browser-only APIs where avoidable, and file I/O goes through an adapter layer, so the same codebase can ship as a web app AND as a desktop app (see 1B) without a rewrite.

## 1A. GPU performance (MANDATORY — top priority)

The graphics card must do the heavy lifting. This is a core requirement, not an optimisation for later.

- **WebGPU as the primary backend** with compute shaders (WGSL) for the whole pipeline: scaling, color adjustments, luminance, levels/gamma, Sobel edge detection, blur/sharpen, ordered/Bayer/blue-noise dithering, mask application, cell averaging, character selection, glyph-atlas rendering, glow/bloom, CRT/glitch post effects, matrix rain simulation (particle/stream state in GPU buffers).
- Error-diffusion dithering (Floyd–Steinberg etc.) is sequential — implement a GPU-friendly variant (e.g. per-row/wavefront parallel or tiled), and keep an exact CPU worker version as an option.
- **WebGL2 fallback** with the same features (fragment shaders) for browsers without WebGPU; Canvas2D only as last resort.
- Request the strong GPU: `powerPreference: "high-performance"` (important on laptops with integrated + dedicated GPU).
- Zero-copy video path: decode video/webcam frames with WebCodecs / `importExternalTexture` straight into GPU textures; avoid CPU readbacks in the live loop. Read back to CPU only for text export.
- AI background removal on the GPU (onnxruntime-web WebGPU execution provider or transformers.js with WebGPU), running every frame for video/webcam if the hardware allows.
- Hardware-accelerated video export: WebCodecs `VideoEncoder` with `hardwareAcceleration: "prefer-hardware"` (H.264/VP9/AV1).
- Export rendering at full resolution (up to 8K images, 4K video) on the GPU.
- In-app **performance panel**: detected GPU name/backend (WebGPU / WebGL2 / CPU), FPS, frame time per pipeline stage (GPU timestamp queries), VRAM-friendly quality setting, and a **built-in benchmark** button.

## 1B. Decision gate: browser or desktop app

- **Milestone 1 is a performance prototype**: the GPU pipeline + matrix rain + live webcam at 4K source → 240 columns, plus 4K video export. Measure it in Chrome/Edge and Firefox on Windows and Linux.
- If the browser version meets the targets in section 11 → continue as web app, and additionally provide the desktop build (below) as a bonus.
- If the browser is **not** fast enough or hits hard limits (VRAM, codecs, file sizes, encoding speed) → **switch to a desktop app only** and tell me clearly why (with the benchmark numbers).
- Desktop target: **Tauri 2** (Rust backend, small installers) for **Windows and Linux** (I use Linux Mint Debian Edition; macOS optional). Inside the app keep the WebGPU UI, and move anything the webview can't do fast enough to Rust: native GPU via `wgpu`, video decode/encode via FFmpeg with hardware encoders (NVENC / AMF / Quick Sync / VAAPI), native file dialogs, drag & drop, batch processing on all CPU cores. Note: Linux webviews (WebKitGTK) may lack WebGPU — in that case the render path must go through native `wgpu` in Rust.
- Build outputs: `.exe`/`.msi` installer for Windows, `.deb` and AppImage for Linux.
- Unit tests (Vitest) for the core: luminance mapping, charset sorting, dithering, text export.
- Clean, documented code. `README.md` with setup, features and keyboard shortcuts.

## 2. Input — accept as many formats as possible

- Drag & drop anywhere, file picker, paste from clipboard (Ctrl+V), webcam (live), and image from URL (handle CORS errors gracefully).
- Images: PNG, JPG/JPEG, WEBP, AVIF, GIF (**animated GIFs stay animated**), BMP, ICO, SVG, TIFF, HEIC/HEIF, PSD (flattened) — use decoder libraries where browsers lack native support (e.g. UTIF for TIFF, libheif/heic2any for HEIC, ag-psd for PSD).
- Video: MP4, WebM, MOV (whatever the browser can decode) — converted live, frame by frame, with a timeline.
- Respect EXIF orientation. Handle huge images (downscale for preview, full quality on export).
- Clear error message for unsupported files.

## 3. "Subject only" — ASCII from the content, not the background

The user wants the ASCII art to come from the actual subject of the image only:

- **AI background removal** in the browser (e.g. `@imgly/background-removal` or a segmentation model via transformers.js / MediaPipe). Lazy-load the model only when the feature is turned on, show download progress.
- Alternative non-AI modes: luminance key, color key (pick a color with eyedropper + tolerance), alpha channel of transparent PNGs.
- Mask refinement: feather, grow/shrink, invert, manual brush (add/erase mask).
- **Auto-crop to subject** (bounding box + adjustable padding).
- Options for the background area: empty (spaces), different charset, dimmed, separate color, or animated matrix rain behind the subject.

## 4. Character sets

- Presets: Standard ramp, Detailed (70 chars), Simple (10 chars), **Letters only**, **Numbers only**, **Symbols only**, Binary (0 1), Hex, Blocks (░▒▓█), Half-blocks (▀▄ — doubles vertical resolution), **Braille** (⠁…⣿, 2×4 sub-pixel, very high detail), Box drawing, Katakana (Matrix style), Dots/Stipple (· • ● — for the dotted look of reference image 1), Slashes & lines.
- **Custom charset**: user types any characters (Unicode allowed).
- **Auto-sort by density**: measure each glyph's real ink coverage in the selected font and sort the ramp automatically. Toggle to keep user order.
- **Fill with text / words mode**: fill the image with a repeating text the user enters (e.g. a name or slogan), brightness controls color/opacity or which letters appear.
- **Edge-aware mode**: Sobel edge detection; on edges, use directional characters ( / \ | - _ ) by gradient angle, like real hand-made ASCII art. Adjustable edge threshold and mix with the fill.
- Mix multiple charsets (e.g. braille for detail + letters for highlights).
- Invert ramp toggle.
- Font: list of monospace fonts (bundle a few nice ones, e.g. JetBrains Mono, IBM Plex Mono, Fira Code, VT323, Press Start 2P), upload own font (TTF/OTF/WOFF), font weight, character spacing, line height, auto aspect-ratio correction for non-square cells.

## 5. Image adjustments & INTENSITY (mandatory)

- **Master "Intensity" slider (0–200 %)** — prominent at the top of the panel. It is a macro that drives how strongly the ASCII effect is applied: contrast of the character mapping, character density (how many cells get "ink"), and glow strength together. At low values the art is sparse and subtle, at high values dense and punchy. Document exactly what it does in the tooltip.
- Plus individual controls: resolution (columns / cell size), brightness, contrast, gamma, exposure, levels (black/white point), threshold, saturation, sharpen, blur, noise, edge strength, **density cutoff** (cells below X brightness become empty — creates the scattered look), detail/local contrast (CLAHE).
- Pre-mapping **dithering** of the luminance before choosing characters: none, Floyd–Steinberg, Atkinson, Jarvis–Judice–Ninke, Stucki, Sierra, Burkes, Bayer 2×2/4×4/8×8, blue noise — with a strength slider.
- Before/after split-view slider over the canvas.

## 6. Color — highlights & background (mandatory)

- Color modes: monochrome, **original image colors per character**, gradient map, duotone, tritone, palette quantization, rainbow/hue-by-position.
- **User picks the highlight color, midtone color and shadow color explicitly** (color pickers + hex input + eyedropper from the image). Adjustable range for what counts as highlight.
- Palette presets: Matrix green, Amber CRT, IBM blue, Gameboy, Cyberpunk (magenta/cyan — reference image 1), Phosphor white glow (reference image 2), Paper (black on cream — reference image 4), Vaporwave, Fire, Ice. Plus **auto palette extraction** from the source image. Save / import / export own palettes.
- **Background designer**: solid color, transparent, linear/radial gradient, the original image (with opacity + blur), custom image, noise/grain, scanlines, vignette, CRT curvature, animated matrix rain.
- Post effects: **glow / bloom** (strength, radius, threshold), chromatic aberration, RGB split, scanlines, CRT flicker, film grain, pixel/JPEG glitch.

## 7. Animation — cmatrix-style and more (mandatory)

The art must not only be static. Required:

- **Matrix rain mode (like `cmatrix`)**: falling glyph streams with a bright "head" character (own color, e.g. white) and a fading trail in the gradient color. The rain reveals the image: inside the subject the characters stay brighter / settle, so the picture forms out of the rain. Controls: speed, stream density, trail length, glyph mutation rate, head color, trail color gradient, direction (down/up/left/right), "settle into image" amount.
- **Color gradient flow**: the color gradient moves across the art (directions, speed, wave shape, loop).
- More animation modes (stackable): decode / scramble reveal (characters shuffle then lock in), typewriter, scanline sweep, glitch bursts, flicker, breathing glow, wave distortion, character jitter (temporal dither), noise drift, pulse to beat (optional microphone-reactive).
- Animated sources (GIF, video, webcam) render live with all effects.
- Timeline with play/pause, loop length, FPS, **seamless loop** option for exports.

## 8. Export (mandatory: text export)

- **Text export panel**: the ASCII result is shown as selectable plain text in a monospace box with a big **"Copy to clipboard"** button, plus **Download .txt**. This must paste correctly anywhere.
  - Options: trim trailing spaces, line endings (LF/CRLF), replace spaces with non-collapsing characters (braille blank U+2800 / NBSP) for platforms that collapse whitespace, wrap in a Markdown/Discord code block, max width.
  - Live **character counter** with warnings for common limits (e.g. Discord 2000, X/Twitter, TikTok/Instagram comments).
- Colored text: **ANSI** (24-bit and 256-color) for terminals, **HTML** (colored spans, self-contained file), BBCode.
- Images: PNG (scale 1×–8×, transparent background option), JPG, WEBP, **SVG** (real text or vector paths — scalable for print/merch).
- Animation: **GIF, MP4, WebM** (WebCodecs + muxer, MediaRecorder fallback), PNG sequence (ZIP), and a JSON frames file.
- Bonus: export a small **terminal player** (Python and Bash script) that plays the animated ASCII directly in a terminal with colors — real cmatrix vibe.
- Size presets for social media: TikTok/Reels/Shorts 9:16 (1080×1920), YouTube 16:9, Square 1:1, LinkedIn 4:5, Wallpaper 4K.

## 9. UI / UX

- Dark, technical, modern look with its own identity (terminal / hacker aesthetic, but clean and professional — not a copy of any existing app). Light theme optional.
- Layout: top bar (file, undo/redo, presets, export), left panel with collapsible sections (Source, Subject, Characters, Adjustments, Color, Background, Animation, Effects), center canvas with zoom & pan and fit/100 % buttons, right panel **Effect stack** (add, reorder by drag, toggle, duplicate effects).
- Every slider: double-click to reset, number input, keyboard fine-tuning, tooltip explaining it.
- **Presets**: 20+ built-in looks (incl. the 4 reference looks), save own presets, import/export as JSON, preset thumbnails. **Randomize** button (with lock icons for settings that shouldn't change).
- Undo/redo (Ctrl+Z / Ctrl+Shift+Z), autosave session to localStorage/IndexedDB, share settings via URL.
- Keyboard shortcuts overlay (`?`), FPS / performance indicator, onboarding hints on first visit, drag-and-drop hint on empty canvas.
- Fully responsive (usable on tablet), accessible (focus states, aria labels, contrast).

## 10. Extra features (implement, and add your own ideas)

- **Layers**: multiple ASCII layers with different charsets/colors and blend modes, each with its own mask.
- **ASCII paint mode**: manually edit characters/colors on the canvas with a brush (draw, erase, pick char).
- **Text/banner tool**: add titles in FIGlet ASCII fonts on top of the art.
- **Batch processing**: drop many images, apply one preset, download as ZIP.
- **Webcam live mode** with fullscreen and snapshot/record buttons (great for content creation).
- History gallery of snapshots in the session to compare versions.
- Region-based settings (e.g. more detail on the face).
- Compare up to 4 presets side by side.
- Anything else you think makes this the best ASCII art tool on the web — list it in `PLAN.md`.

## 11. Quality bar / acceptance criteria

- GPU path active by default; the performance panel proves it (backend + GPU name shown).
- A 1920×1080 image converts in under 100 ms at 200 columns on a dedicated GPU.
- Webcam/1080p video with all effects (incl. glow + matrix rain) runs live at **≥60 FPS at 240 columns** on a mid-range dedicated GPU, ≥30 FPS on integrated graphics.
- 4K video export at least real-time speed with hardware encoding.
- Braille mode (highest detail) stays smooth at ≥30 FPS live.
- All features above are present and working, verified in the browser.
- Text export pastes correctly into a text editor, Discord and a terminal.
- No console errors, no UI freezes, graceful errors for bad files.
- `npm run build` produces a working static build (if web), the Tauri build produces working installers (if desktop). `npm test` passes.
- At the end, give me a short report: browser vs. desktop decision with benchmark numbers, what's done, what's extra, known limitations, how to deploy/install.
