/**
 * Regenerate the pictures and the video in docs/media from the running app.
 *
 *   npm run build && npm run preview -- --port 4188     (first terminal)
 *   node scripts/capture-media.mjs [stills|video]       (second terminal)
 *
 * Everything shows the real app playing its built-in demo. The page gets a
 * simulated clock that moves one video frame at a time, so the result is
 * smooth and the same on every computer. Uses the installed Chrome. ffmpeg
 * must be on PATH.
 */
/* global Event, HTMLInputElement, localStorage */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:4188';
const OUT = resolve(import.meta.dirname, '../../docs/media');
const PUBLIC = resolve(import.meta.dirname, '../public');
const FPS = 30;
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
  args: ['--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
});

async function open(scenario, { renderer = '3d', ...options } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.25, reducedMotion: 'no-preference', ...options,
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-01-01T12:00:00') });
  await page.addInitScript((r) => {
    localStorage.setItem('latency-aquarium:view', JSON.stringify({ renderer: r, quality: 'high' }));
    localStorage.setItem('latency-aquarium:guide', 'done');
  }, renderer);
  await page.goto(URL);
  // Without this the clock also follows real time between frames.
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00'));
  for (;;) {
    await page.clock.runFor(100);
    if (!(await page.getByText('Filling the tank…').isVisible())) break;
    await page.waitForTimeout(50);
  }
  await page.getByRole('button', { name: new RegExp(`^${scenario}`) }).click();
  return page;
}

const seek = (page, ms) =>
  page.evaluate((value) => {
    const slider = document.querySelector('input[type=range]');
    // React watches the native setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, String(value));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, ms);

async function still(file, scenario, at, { act, warmUp = 9000, ...options } = {}) {
  const page = await open(scenario, options);
  await seek(page, at - warmUp);
  await page.clock.runFor(warmUp);
  await act?.(page);
  const type = file.endsWith('.png') ? {} : { type: 'jpeg', quality: 86 };
  await page.screenshot({ path: file, ...type });
  await page.context().close();
}

const cinematic = async (page) => {
  await page.keyboard.press('c');
  await page.clock.runFor(1200);
  // CSS fades run on real time.
  await page.waitForTimeout(600);
};

async function stills() {
  const temp = mkdtempSync(join(tmpdir(), 'aquarium-'));
  await Promise.all([
    still(join(OUT, 'details.jpg'), 'Latency Spike', 34_000, {
      act: async (page) => {
        await page.locator('.targets button', { hasText: 'Database' }).click();
        await page.keyboard.press('f');
        await page.clock.runFor(5000);
      },
    }),
    still(join(OUT, 'intermittent.jpg'), 'Intermittent', 57_000),
  ]);
  await Promise.all([
    still(join(OUT, 'outage.jpg'), 'Network Recovery', 25_000, { warmUp: 16_000 }),
    still(join(OUT, 'cinematic.jpg'), 'Stable Network', 16_000, { act: cinematic }),
    still(join(OUT, 'mobile.jpg'), 'Latency Spike', 21_000, {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      act: (page) => page.evaluate(() => document.documentElement.scrollTo(0, 0)),
    }),
  ]);
  await Promise.all([
    still(join(temp, '2d.png'), 'Stable Network', 14_000, { renderer: '2d', deviceScaleFactor: 1 }),
    still(join(temp, '3d.png'), 'Stable Network', 14_000, { deviceScaleFactor: 1 }),
    still(join(PUBLIC, 'social-preview.jpg'), 'Stable Network', 27_000, {
      viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1, warmUp: 17_000,
      act: async (page) => {
        await cinematic(page);
        await page.evaluate(() => {
          document.querySelectorAll('.cinema-bar, .tank-badge, .tank-caption, .fish-labels').forEach((e) => {
            e.style.visibility = 'hidden';
          });
          const title = document.createElement('div');
          title.innerHTML =
            '<div style="font-size:62px;font-weight:720;letter-spacing:-0.02em">Latency Aquarium</div>' +
            '<div style="font-size:27px;margin-top:10px">Your network connections as living fish, with a rewind button</div>';
          title.style.cssText =
            'position:fixed;inset:auto 0 0;padding:120px 56px 44px;color:#fff;z-index:99;line-height:1.15;' +
            'background:linear-gradient(transparent,rgb(3 14 24 / .9) 70%)';
          document.body.append(title);
        });
      },
    }),
  ]);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', join(temp, '2d.png'), '-i', join(temp, '3d.png'),
    '-filter_complex', '[0][1]hstack,scale=2000:-1:flags=lanczos', '-q:v', '4', join(OUT, '2d-and-3d.jpg'),
  ]);
  rmSync(temp, { recursive: true });
}

/** Opening, latency rises, the fish reacts, recovery, replay, cinematic ending. */
async function video() {
  const page = await open('Latency Spike', { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const frames = mkdtempSync(join(tmpdir(), 'aquarium-'));
  let count = 0;
  const film = async (seconds, each) => {
    const total = Math.round(seconds * FPS);
    for (let i = 0; i < total; i++) {
      await each?.(i / total);
      await page.clock.runFor(count % 3 ? 33 : 34);
      await page.screenshot({ path: join(frames, `${String(count++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
    }
  };
  const speed = (label) => page.getByRole('button', { name: label, exact: true }).click();

  await page.getByRole('button', { name: 'Stable Network' }).click();
  await page.clock.runFor(9000);
  await page.getByRole('button', { name: 'Latency Spike' }).click();
  await page.keyboard.press('c');
  for (let i = 0; i < 3; i++) await page.keyboard.press('+');
  await page.clock.runFor(2000);
  await film(1.2);
  await page.keyboard.press('0');
  await film(3.3);
  await page.keyboard.press('Escape');
  await film(1.2);
  await page.locator('.targets button', { hasText: 'Database' }).click();
  await page.keyboard.press('f');
  await film(1.2);
  await speed('4x');
  await film(13);
  await page.keyboard.press('Escape');
  await page.keyboard.press('0');
  await film(1.4);
  await page.getByRole('button', { name: 'Pause' }).click();
  // Drag the timeline back into the incident.
  await film(2.6, (t) => seek(page, Math.round(62_000 - 34_000 * (0.5 - Math.cos(Math.PI * t) / 2))));
  await film(1);
  await speed('1x');
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.keyboard.press('c');
  await film(3.5);
  await page.context().close();

  const input = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg')];
  execFileSync('ffmpeg', [
    ...input, '-vf', 'scale=1280:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28',
    '-movflags', '+faststart', join(OUT, 'promo.mp4'),
  ]);
  // A light loop for the README, which cannot play videos from the repository.
  execFileSync('ffmpeg', [
    ...input, '-vf', 'fps=10,scale=640:-1:flags=lanczos', '-c:v', 'libwebp', '-loop', '0',
    '-quality', '40', '-compression_level', '4', join(OUT, 'promo.webp'),
  ]);
  rmSync(frames, { recursive: true });
  console.log(`${count} frames, ${(count / FPS).toFixed(1)} s`);
}

const what = process.argv[2];
if (what !== 'video') await stills();
if (what !== 'stills') await video();
await browser.close();
