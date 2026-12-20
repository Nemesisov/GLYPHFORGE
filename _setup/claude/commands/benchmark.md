Run the GLYPHFORGE performance benchmark.

1. Use the in-app benchmark (or build it if it doesn't exist yet): reference images + a 1080p and a 4K test video/webcam stream, at 160 / 240 columns and in Braille mode, with glow + matrix rain on.
2. Measure per backend (WebGPU, WebGL2, CPU): FPS, frame time per pipeline stage, image conversion time, video export speed.
3. Append the results to `docs/BENCHMARKS.md` with date, GPU name, OS, browser/app.
4. Compare against the targets in PROMPT.md §11 and say clearly which targets pass or fail and what the bottleneck is.
5. If targets fail in the browser, propose the switch to the Tauri desktop app (PROMPT.md §1B) — do not switch without telling me.

$ARGUMENTS
