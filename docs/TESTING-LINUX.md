# Running the Milestone 1 benchmark on Linux Mint (LMDE)

The decision gate (PROMPT.md §1B) needs numbers from Linux too. Steps:

## 1. Tools

```bash
sudo apt update
sudo apt install git ffmpeg curl
# Node.js 22 LTS or newer (the Debian package is too old) — via nvm:
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
# open a new terminal, then:
nvm install --lts
node --version   # should print v22 or newer
```

## 2. Project

```bash
cd ~/path/to/GLYPHFORGE
npm ci                    # installs the exact dependency versions
npm run gen:test-media    # optional: 1080p/4K test videos into test-media/large/
npm run dev               # starts http://localhost:5173
```

## 3. Benchmark

Open these URLs one after another (wait until the tab title says **BENCH DONE**, about 15–60 s):

| URL | What it measures |
|---|---|
| `http://localhost:5173/?bench=auto` | default backend (WebGPU if available, else WebGL2) |
| `http://localhost:5173/?bench=auto&backend=webgl2` | WebGL2 fallback |

Do this in **Chrome** and in **Firefox**. Every run writes a JSON file into `bench-results/` in the
project folder. Send me those files (or just tell me they are there).

Alternatively click **Run benchmark** in the right panel and use **Copy as Markdown**.

## 4. GPU notes for Linux

- **Check what Chrome uses:** open `chrome://gpu`. "WebGPU: Hardware accelerated" means WebGPU works.
  If it says disabled: `chrome://flags` → enable **Unsafe WebGPU Support** and **Vulkan**, restart.
  If WebGPU stays unavailable, GLYPHFORGE automatically uses WebGL2 (still on the GPU).
- **Firefox:** WebGPU may still be off on Linux; then WebGL2 is used automatically.
- **Hardware video encoding:** Chrome on Linux encodes in hardware only through VA-API (Intel / AMD
  with Mesa). With the NVIDIA proprietary driver, Chrome usually falls back to the software encoder —
  the export test result shows "Hardware acceleration: not available" in that case. That is one of
  the facts the browser-vs-desktop decision depends on (a Tauri desktop build could use NVENC via
  FFmpeg directly).
- **Which GPU on a dual-GPU laptop:** `DRI_PRIME=1 google-chrome` starts Chrome on the second GPU
  (Mesa drivers); for NVIDIA Optimus use `prime-run google-chrome` (package `nvidia-prime`).

## 5. Desktop app on Linux (optional)

Two ways to get it:

- **From GitHub (no build tools needed):** on the repository page → **Actions** → **Desktop app** →
  **Run workflow**. After about 10 minutes, download the `glyphforge-Linux` artifact from the
  finished run, unzip it, then install the `.deb` (`sudo apt install ./GLYPHFORGE_*.deb`) or make
  the AppImage executable (`chmod +x GLYPHFORGE_*.AppImage`) and start it.
- **Build it yourself:**
  ```bash
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev librsvg2-dev patchelf
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh   # Rust; open a new terminal afterwards
  npm run tauri:dev       # opens the app window (first start compiles for a few minutes)
  npm run tauri:build     # installers → src-tauri/target/release/bundle/deb and /appimage
  ```

What to expect: the Linux app runs in **WebKitGTK** (the GNOME web engine), not Chromium. It
normally has **no WebGPU**, so GLYPHFORGE uses WebGL2 (still on the graphics card). Look at the
**Performance** panel: "Runtime: Desktop app · WebKitGTK" and the active backend. Hardware video
export is not available there yet (Milestone 12 adds FFmpeg with NVENC/VAAPI). Please run the
benchmark in the app and use **Copy as Markdown**.

If the window stays blank or black with the NVIDIA driver: the app already sets
`WEBKIT_DISABLE_DMABUF_RENDERER=1` for NVIDIA; if it still happens, start it from a terminal and
send me the output.
