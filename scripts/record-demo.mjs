// Records docs/demo.gif by driving the running app in headless Chromium.
//
//   npm run dev            # in another terminal
//   node scripts/record-demo.mjs
//
// Env: BASE_URL (default http://localhost:3000), CLIP_1/CLIP_2 (files queued in
// the demo). Requires ffmpeg on PATH for the palette step.

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const CLIP_1 = process.env.CLIP_1 ?? '/tmp/vtt-demo/team-sync.mp4';
const CLIP_2 = process.env.CLIP_2 ?? '/tmp/vtt-demo/customer-interview.mp4';
const FRAME_DIR = '/tmp/vtt-frames';
const OUT = new URL('../docs/demo.gif', import.meta.url).pathname;
const FPS = 8;

rmSync(FRAME_DIR, { recursive: true, force: true });
mkdirSync(FRAME_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ['--no-sandbox', '--force-device-scale-factor=2'] });
const page = await browser.newPage({
  viewport: { width: 980, height: 780 },
  deviceScaleFactor: 2,
  permissions: ['clipboard-read', 'clipboard-write'],
});

let frames = 0;
async function shot() {
  await page.screenshot({ path: join(FRAME_DIR, `f${String(frames++).padStart(4, '0')}.png`) });
}
async function frame(hold = 120) {
  await shot();
  await sleep(hold);
}
async function dwell(n = 3, hold = 120) {
  for (let i = 0; i < n; i++) await frame(hold);
}

let cursorAt = { x: 490, y: 700 };
async function setCursor(x, y) {
  await page.evaluate(
    ([cx, cy]) => {
      const el = document.getElementById('__demo_cursor');
      if (el) {
        el.style.left = `${cx}px`;
        el.style.top = `${cy}px`;
      }
    },
    [x, y],
  );
}
async function move(x, y, steps = 8) {
  const from = { ...cursorAt };
  for (let i = 1; i <= steps; i++) {
    const ix = from.x + ((x - from.x) * i) / steps;
    const iy = from.y + ((y - from.y) * i) / steps;
    await page.mouse.move(ix, iy);
    await setCursor(ix, iy);
    cursorAt = { x: ix, y: iy };
    await frame(55);
  }
}
// Eased scrolling so the GIF does not jump between distant positions.
async function scrollBy(dy, steps = 8) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await frame(60);
  }
  // Chromium animates wheel scrolling, so wait for scrollY to stop moving
  // before anything measures element positions.
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const y = await page.evaluate(() => window.scrollY);
    if (y === last) break;
    last = y;
    await sleep(50);
  }
  await dwell(2);
}
async function clickAt(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no box');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await move(cx, cy, 7);
  await setCursor(cx + 1, cy + 1);
  await page.mouse.down();
  await sleep(120);
  await page.mouse.up();
  await dwell(2);
}

await page.goto(BASE_URL, { waitUntil: 'networkidle' });
await page.addStyleTag({
  content: `
    nextjs-portal { display: none !important; }
    #__demo_cursor {
      position: fixed; z-index: 2147483647; width: 18px; height: 18px;
      margin: -9px 0 0 -9px; border-radius: 9999px;
      background: rgba(24, 24, 27, 0.85); border: 2px solid #fff;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45); pointer-events: none;
      transition: transform 60ms linear;
    }
  `,
});
await page.evaluate(() => {
  const el = document.createElement('div');
  el.id = '__demo_cursor';
  el.style.left = '490px';
  el.style.top = '700px';
  document.body.appendChild(el);
});
await setCursor(cursorAt.x, cursorAt.y);
await dwell(4);

// 1. Pick two files — the queue accepts multiple selections.
await move(440, 300, 8);
await page.setInputFiles('#file', [CLIP_1, CLIP_2]);
await dwell(5); // queue shows two Pending rows

// 2. Scroll just far enough to reach the newest saved session.
await scrollBy(520);

// 3. Reopen a previously saved transcript.
const newest = page.locator('section button[class*="text-left"]').first();
await clickAt(newest);

// 4. Scroll back up to read it, then copy.
await scrollBy(-560);
await dwell(3);
const copy = page.getByRole('button', { name: /^(Copy|Copied)$/ }).first();
await clickAt(copy);
const copied = (await copy.textContent())?.trim();
if (copied !== 'Copied') throw new Error(`copy button did not confirm, saw "${copied}"`);
await move(cursorAt.x + 70, cursorAt.y + 60, 5);
await dwell(4);

await browser.close();

execFileSync(
  'ffmpeg',
  [
    '-v', 'error', '-y',
    '-framerate', String(FPS), '-i', join(FRAME_DIR, 'f%04d.png'),
    '-vf',
    'fps=8,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
    '-loop', '0', OUT,
  ],
  { stdio: 'inherit' },
);

console.log(`wrote ${OUT} from ${frames} frames`);
