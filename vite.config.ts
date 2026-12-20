import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Dev-server only: receives unattended benchmark results (src/bench/autorun.ts) and writes them
 * to bench-results/. Not present in production builds — the app itself never sends data anywhere.
 */
function benchCollector(): Plugin {
  return {
    name: 'glyphforge-bench-collector',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__bench', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
        req.on('end', () => {
          const dir = join(server.config.root, 'bench-results');
          mkdirSync(dir, { recursive: true });
          const file = join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
          writeFileSync(file, body);
          server.config.logger.info(`[bench] saved ${file}`);
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

/**
 * Cross-origin isolation (COOP + COEP) gives high-resolution timers (performance.now)
 * and SharedArrayBuffer for multi-threaded WASM later (segmentation, decoders).
 * `credentialless` keeps loading images from other origins possible (image-from-URL input).
 */
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  plugins: [react(), benchCollector()],
  // Desktop app (`npm run tauri:dev`): keep the Rust compiler output visible, and don't reload the
  // page when cargo writes into src-tauri/.
  clearScreen: false,
  server: { headers: isolationHeaders, watch: { ignored: ['**/src-tauri/**'] } },
  preview: { headers: isolationHeaders },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
