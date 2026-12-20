#!/usr/bin/env node
/**
 * `tauri icon` also writes Android, iOS, macOS (.icns) and Microsoft Store variants. GLYPHFORGE
 * ships for Windows only, so those are removed after `npm run tauri:icons`.
 */
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'src-tauri', 'icons');
for (const name of readdirSync(dir)) {
  if (
    name === 'android' ||
    name === 'ios' ||
    /^Square\d+x\d+Logo\.png$/.test(name) ||
    name === 'StoreLogo.png' ||
    name === 'icon.icns'
  ) {
    rmSync(join(dir, name), { recursive: true, force: true });
  }
}
console.log('✓ kept desktop icons only:', readdirSync(dir).join(', '));
