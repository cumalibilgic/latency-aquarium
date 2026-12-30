/**
 * Measure how fast the 3D tank draws on this computer.
 *
 *   npm run build && npm run preview -- --port 4188
 *   node scripts/measure-performance.mjs
 *
 * Frame rate limits are off, and every frame waits until the graphics card has
 * finished. The numbers show the headroom of the machine, not what a 60 Hz
 * screen displays. Uses the installed Chrome.
 */
/* global localStorage, performance, requestAnimationFrame, WebGL2RenderingContext, window */
import { chromium } from '@playwright/test';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:4188';
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
  args: [
    '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
  ],
});
const rows = [];
for (const [width, height] of [[1440, 900], [1920, 1080], [2560, 1440]]) {
  for (const quality of ['low', 'medium', 'high']) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await page.addInitScript((q) => {
      localStorage.setItem('latency-aquarium:view', JSON.stringify({ renderer: '3d', quality: q }));
      localStorage.setItem('latency-aquarium:guide', 'done');
      const counts = { calls: 0 };
      Object.assign(window, { counts });
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const original = WebGL2RenderingContext.prototype[name];
        WebGL2RenderingContext.prototype[name] = function (...args) {
          counts.calls += 1;
          return original.apply(this, args);
        };
      }
    }, quality);
    await page.goto(URL);
    await page.locator('.fish-labels button[data-shown=true]').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(1000);
    const result = await page.evaluate(async () => {
      const canvas = document.querySelector('.tank canvas');
      const gl = canvas.getContext('webgl2');
      const pixel = new Uint8Array(4);
      const times = [];
      const calls = window.counts.calls;
      let last = performance.now();
      const end = last + 2500;
      while (last < end) {
        await new Promise(requestAnimationFrame);
        // Reading a pixel back blocks until everything queued before it is drawn.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const now = performance.now();
        times.push(now - last);
        last = now;
      }
      times.shift();
      times.sort((a, b) => a - b);
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        median: times[times.length >> 1],
        p95: times[Math.floor(times.length * 0.95)],
        calls: Math.round((window.counts.calls - calls) / times.length),
        pixels: `${canvas.width}x${canvas.height}`,
        gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      };
    });
    if (!rows.length) console.log(result.gpu);
    rows.push({
      window: `${width}x${height}`, quality, drawn: result.pixels,
      'median ms': +result.median.toFixed(2), 'p95 ms': +result.p95.toFixed(2), 'draw calls': result.calls,
    });
    await context.close();
  }
}
console.table(rows);
await browser.close();
