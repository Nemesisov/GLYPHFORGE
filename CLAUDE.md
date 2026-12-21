# GLYPHFORGE — Project rules for Claude Code

This file is loaded automatically in every session. Keep it short and up to date.

## What this project is
An image / video / webcam → ASCII art studio with live animation (cmatrix-style rain, color gradient flow), subject-only conversion (background removal), deep settings, and text + image + video export.
The full specification is in **`PROMPT.md`** — it is the source of truth. Read it completely before the first change in a new session if you don't know it yet.

## Non-negotiable rules
1. **UI language is English.** All user-facing strings live in `src/i18n/en.ts`. No hardcoded UI text in components.
2. **GPU first.** Processing and rendering run on the GPU (WebGPU primary, WebGL2 fallback, CPU only as last resort). Never add a per-frame CPU readback in the live loop. Request `powerPreference: "high-performance"`.
3. **Decision gate (PROMPT.md §1B):** Milestone 1 is a performance prototype. If the browser misses the targets in PROMPT.md §11, switch to a Tauri 2 desktop app (Windows + Linux; Linux was dropped on 2026-12-20 and brought back for 1.1.0 on 2026-12-21 at Daniel's request, so a friend on Linux can use the app). Record the decision and numbers in `docs/DECISIONS.md` and `docs/BENCHMARKS.md`.
4. **Not a copy of Dither Boy** — no name, branding, layout or wording taken from it.
5. **100 % local.** No backend, no telemetry, no uploading user images.
6. Platform-agnostic core: processing/rendering/export code must not depend on browser-only APIs where avoidable; file I/O through an adapter (`src/platform/`).

## Workflow
- `PLAN.md` = the lean roadmap (scope cut 2026-12-21): what is built, in which order; dropped features are listed there. Tick items only when they are verified working in the app.
- Work milestone by milestone. After each one: build, run, test in the browser, fix, update `PLAN.md`, commit.
- Log architectural decisions in `docs/DECISIONS.md` (date, decision, reason).
- Log performance measurements in `docs/BENCHMARKS.md` (hardware, backend, resolution, columns, FPS / ms per stage).
- Ideas beyond the spec → `PLAN.md` section "Extra features".
- Use git: `git init` on the first run if `.git` doesn't exist; small, descriptive commits per feature.

## Slash commands (in `.claude/commands/`)
If `.claude/commands/` does not exist yet, copy `_setup/claude/` → `.claude/` and `_setup/vscode/` → `.vscode/` first (that is what `setup.bat` / `setup.sh` do).
- `/kickoff` — first session: read everything, create PLAN.md, set up the project.
- `/next` — implement the next open milestone.
- `/benchmark` — run the performance benchmark and update docs/BENCHMARKS.md.
- `/verify` — full check of all ticked features against PROMPT.md.
- `/status` — short status report.

## Reference images
`reference/` contains 4 target looks (see `reference/README.md`). Each must be reproducible with a built-in preset, and they are the default test images.

## Code conventions
- TypeScript strict, no `any` without a comment explaining why.
- Shaders in `src/gpu/shaders/*.wgsl` (and `*.glsl` for the WebGL2 fallback), one effect per file.
- Unit tests (Vitest) next to the core modules: `*.test.ts`.
- The user (Daniel) is a PC technician with hardware knowledge; he tests on Windows 11 and has no Linux machine himself. Explain hardware/GPU-related findings clearly. Windows is the main target; Linux (AppImage/.deb, WebKitGTK, WebGL2) is built by GitHub Actions and still untested by hand, so never claim it was verified.
