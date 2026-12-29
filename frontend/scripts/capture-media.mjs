/**
 * Regenerate the pictures in docs/media from the running app.
 *
 *   .\scripts\start.ps1 -NoBrowser          (first terminal)
 *   node scripts/capture-media.mjs          (second terminal, in frontend/)
 *
 * Uses the installed Chrome. ffmpeg must be on PATH for the GIF.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:8765';
const OUT = resolve(import.meta.dirname, '../../docs/media');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' });

async function openScenario(name, options) {
  const page = await browser.newPage({ reducedMotion: 'no-preference', ...options });
  await page.goto(URL);
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  return page;
}

async function playUntil(page, ms) {
  await page.waitForFunction(
    (goal) => Number(document.querySelector('input[type=range]').value) >= goal,
    ms,
  );
}

async function still(name, scenario, at, options, select) {
  const page = await openScenario(scenario, options);
  await page.getByRole('button', { name: '2x' }).click();
  await playUntil(page, at);
  if (select) await page.locator('.targets button', { hasText: select }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, name) });
  await page.close();
}

async function gif() {
  const page = await openScenario('Network Recovery', { viewport: { width: 1200, height: 760 } });
  const frames = mkdtempSync(join(tmpdir(), 'aquarium-'));
  await page.getByRole('button', { name: '4x' }).click();
  const started = Date.now();
  let count = 0;
  while (Date.now() - started < 16_500) {
    const due = started + count * 100;
    if (Date.now() < due) await page.waitForTimeout(due - Date.now());
    await page.screenshot({
      path: join(frames, `${String(count++).padStart(4, '0')}.jpg`),
      type: 'jpeg',
      quality: 95,
    });
  }
  const fps = (count / ((Date.now() - started) / 1000)).toFixed(2);
  await page.close();
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', fps, '-i', join(frames, '%04d.jpg'),
    '-vf',
    'scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    join(OUT, 'demo.gif'),
  ]);
  rmSync(frames, { recursive: true });
  console.log(`demo.gif: ${count} frames at ${fps} fps`);
}

const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 };
await Promise.all([
  still('aquarium.png', 'Latency Spike', 19_000, desktop),
  still('details.png', 'Latency Spike', 34_000, desktop, 'Database'),
  still('intermittent.png', 'Intermittent', 50_000, desktop),
]);
// On its own, so that nothing else slows the capture down.
await gif();
await browser.close();
