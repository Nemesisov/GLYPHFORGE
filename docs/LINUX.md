# GLYPHFORGE on Linux

GLYPHFORGE 1.1 runs on Linux as a desktop app (AppImage / .deb) and in the browser.
Linux builds come from GitHub Actions on Ubuntu 22.04, so they run on any distribution with a
reasonably recent glibc (Ubuntu 22.04+, Debian 12+, Linux Mint 21+, Fedora, Arch, …).

> **Status:** built for 1.1.0 but **not yet tested on a real Linux machine by the author** (the
> project is developed on Windows). Please report what you see — see "What to send" below.

## Install the desktop app

Download from the [Releases](../../releases) page:

- **AppImage** (any distribution, no install):
  ```bash
  chmod +x GLYPHFORGE_*.AppImage
  ./GLYPHFORGE_*.AppImage
  ```
  If it does not start, your system may lack FUSE 2: `sudo apt install libfuse2`
  (Ubuntu 22.04+: `libfuse2`; 24.04: `libfuse2t64`) or run `./GLYPHFORGE_*.AppImage --appimage-extract-and-run`.
- **.deb** (Debian, Ubuntu, Mint):
  ```bash
  sudo apt install ./GLYPHFORGE_*.deb
  ```

## What works differently from Windows

The Windows app runs in WebView2 (Chromium). The Linux app runs in **WebKitGTK**, the GNOME web
engine, which is a different browser engine:

| Feature | Windows app | Linux app |
| --- | --- | --- |
| Rendering | WebGPU | normally **WebGL2** (still on the graphics card) |
| MP4 / WebM / video-file GIF export | yes (hardware encoder) | needs **WebCodecs**; if WebKitGTK lacks it, the Export panel says so |
| GIF export from an image | yes | yes |
| PNG, text, HTML, SVG, ANSI export | yes | yes |
| AI subject detection, webcam | yes | **not verified** — depends on the WebKitGTK version |

Open the **Performance** panel to see the engine ("Desktop app · WebKitGTK") and the backend in use.

**For the full feature set on Linux, use the browser version** — Chrome / Chromium / Edge give
WebGPU (if enabled) and WebCodecs video export:

```bash
./start-browser.sh      # needs Node.js 22+; opens http://localhost:5173
```

## GPU notes

- **Blank or black window with the NVIDIA driver:** the app already sets
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` for NVIDIA. If the window is still blank, start it from a
  terminal and note the output. You can also try `WEBKIT_DISABLE_COMPOSITING_MODE=1 ./GLYPHFORGE_*.AppImage`.
- **WebGPU in Chrome:** open `chrome://gpu`. "WebGPU: Hardware accelerated" means it works. If it is
  disabled, enable **Unsafe WebGPU Support** and **Vulkan** in `chrome://flags` and restart.
  Without WebGPU, GLYPHFORGE uses WebGL2 automatically.
- **Hardware video encoding in Chrome:** on Linux only through VA-API (Intel / AMD with Mesa). With
  the NVIDIA proprietary driver Chrome usually falls back to the software encoder (slower, still works).
- **Dual-GPU laptops:** `DRI_PRIME=1 ./GLYPHFORGE_*.AppImage` (Mesa) or `prime-run …` (NVIDIA Optimus).

## Build it yourself

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh     # Rust; open a new terminal afterwards
# Node.js 22+ (the distribution package is usually too old) — e.g. via nvm: https://github.com/nvm-sh/nvm
./build-app.sh          # builds, then collects the AppImage and .deb in ./GLYPHFORGE-App
```

Development: `npm run tauri:dev` (app window with hot reload) or `./start-browser.sh`.

## What to send

If something does not work, send: the distribution and version, the GPU and driver
(`lspci -k | grep -A3 VGA`), the "Runtime" and "Backend" lines of the Performance panel, and the
terminal output when starting the app from a terminal.

Optional benchmark: open `http://localhost:5173/?bench=auto` in the dev server (wait for the tab
title "BENCH DONE"); the result is written to `bench-results/`.
