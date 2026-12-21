#!/usr/bin/env bash
# Builds the Linux desktop app and puts the finished files in the folder "GLYPHFORGE-App".
set -euo pipefail
cd "$(dirname "$0")"

command -v node >/dev/null || { echo "Node.js 22 or newer is missing (https://nodejs.org or nvm)."; exit 1; }
command -v cargo >/dev/null || { echo "Rust is missing: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"; exit 1; }
if ! pkg-config --exists webkit2gtk-4.1 2>/dev/null; then
  echo "WebKitGTK development files are missing. On Debian / Ubuntu / Mint run:"
  echo "  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf"
  exit 1
fi

[ -d node_modules ] || npm ci
npm run tauri:build -- --bundles deb,appimage

VER="$(node -p "require('./package.json').version")"
rm -rf GLYPHFORGE-App
mkdir GLYPHFORGE-App
cp src-tauri/target/release/bundle/appimage/GLYPHFORGE_"${VER}"_*.AppImage GLYPHFORGE-App/
cp src-tauri/target/release/bundle/deb/GLYPHFORGE_"${VER}"_*.deb GLYPHFORGE-App/
chmod +x GLYPHFORGE-App/*.AppImage

echo
echo "Done. Your app is in: $PWD/GLYPHFORGE-App"
echo "  *.AppImage = run directly:  ./GLYPHFORGE-App/GLYPHFORGE_${VER}_amd64.AppImage"
echo "  *.deb      = install:       sudo apt install ./GLYPHFORGE-App/GLYPHFORGE_${VER}_amd64.deb"
command -v xdg-open >/dev/null && xdg-open GLYPHFORGE-App >/dev/null 2>&1 || true
