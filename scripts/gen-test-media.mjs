#!/usr/bin/env node
/**
 * Generates benchmark test videos with the locally installed ffmpeg into test-media/large/
 * (git-ignored). Content: reference image 01 panning slowly + temporal noise, so the decoder and
 * the ASCII pipeline see camera-like, changing frames.
 *
 *   npm run gen:test-media            # all clips
 *   npm run gen:test-media -- --force # overwrite existing files
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'test-media', 'large');
const image = join(root, 'reference', '01-dither-skull-magenta-cyan.png');
const force = process.argv.includes('--force');
const seconds = 10;

const probe = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error(
    'ffmpeg not found. Install it (Windows: winget install Gyan.FFmpeg · Debian/Ubuntu/Mint: sudo apt install ffmpeg).',
  );
  process.exit(1);
}
if (!existsSync(image)) {
  console.error(`Source image not found: ${image}`);
  console.error('Copy the reference images into reference/ first.');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const clips = [
  { name: 'test-1080p30.mp4', w: 1920, h: 1080, fps: 30, codec: 'h264' },
  { name: 'test-1080p60.mp4', w: 1920, h: 1080, fps: 60, codec: 'h264' },
  { name: 'test-2160p30.mp4', w: 3840, h: 2160, fps: 30, codec: 'h264' },
  { name: 'test-2160p60.mp4', w: 3840, h: 2160, fps: 60, codec: 'h264' },
  { name: 'test-1080p30.webm', w: 1920, h: 1080, fps: 30, codec: 'vp9' },
];

for (const c of clips) {
  const out = join(outDir, c.name);
  if (existsSync(out) && !force) {
    console.log(`✓ ${c.name} exists (use --force to regenerate)`);
    continue;
  }
  const sw = Math.round(c.w * 1.2);
  const filter = [
    `scale=${sw}:-2:flags=bicubic`,
    `crop=${c.w}:${c.h}:x='(iw-ow)/2+sin(t*0.6)*(iw-ow)/2':y='(ih-oh)/2+cos(t*0.45)*(ih-oh)/2'`,
    `noise=alls=6:allf=t`,
    `format=yuv420p`,
  ].join(',');
  // Bitrate caps similar to real cameras / downloaded videos (4K ≈ 45 Mbit/s, 1080p ≈ 12 Mbit/s).
  const maxrate = c.w >= 3840 ? 45 : 12;
  const codecArgs =
    c.codec === 'h264'
      ? [
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-maxrate',
          `${maxrate}M`,
          '-bufsize',
          `${maxrate * 2}M`,
          '-profile:v',
          'high',
          '-movflags',
          '+faststart',
        ]
      : [
          '-c:v',
          'libvpx-vp9',
          '-deadline',
          'realtime',
          '-cpu-used',
          '8',
          '-row-mt',
          '1',
          '-b:v',
          `${maxrate}M`,
        ];
  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-loop',
    '1',
    '-framerate',
    String(c.fps),
    '-i',
    image,
    '-t',
    String(seconds),
    '-vf',
    filter,
    '-r',
    String(c.fps),
    ...codecArgs,
    '-an',
    out,
  ];
  console.log(`… ${c.name} (${c.w}×${c.h} @ ${c.fps} fps, ${c.codec})`);
  const t0 = Date.now();
  const r = spawnSync('ffmpeg', args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`✗ ${c.name} failed`);
    process.exit(1);
  }
  console.log(`✓ ${c.name} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
