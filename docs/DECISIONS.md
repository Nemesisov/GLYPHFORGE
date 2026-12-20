# Decision log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-20 | GPU-first architecture (WebGPU → WebGL2 → CPU) | Performance is a core requirement |
| 2026-12-20 | Browser vs. Tauri desktop app decided after Milestone 1 benchmark | See PROMPT.md §1B |
| 2026-12-20 | Toolchain: Vite 8, React 19, Zustand 5, Vitest 5, ESLint 10 + typescript-eslint 8, Prettier 3 | Current stable versions at kickoff |
| 2026-12-20 | TypeScript pinned to 6.0.x (not 7.x) | typescript-eslint 8.76 supports TS `<6.1`; TS 7 (native Go port) breaks type-aware linting for now |
| 2026-12-20 | mediabunny for video demux/decode feeding and MP4/WebM muxing | One maintained library (successor of mp4-muxer/webm-muxer) built on WebCodecs; MPL-2.0 |
| 2026-12-20 | Dev/preview server sends COOP `same-origin` + COEP `credentialless` | Cross-origin isolation → precise timers and SharedArrayBuffer (multi-threaded WASM later); `credentialless` still allows image-from-URL |
| 2026-12-20 | No AGPL / non-commercial ML models by default (skip `@imgly/background-removal`, RMBG) | Keep licensing clean for web + desktop distribution; use permissive models via onnxruntime-web / MediaPipe |
| 2026-12-20 | GPU submission on the main thread; heavy CPU work in Web Workers | Submission is cheap; `importExternalTexture` needs the video element on the main thread. Revisit OffscreenCanvas-in-worker if UI jank appears |
| 2026-12-20 | Reference images are served only by the dev server (`/reference/…`) as test inputs, never bundled | reference/README.md: references only, don't ship them |
