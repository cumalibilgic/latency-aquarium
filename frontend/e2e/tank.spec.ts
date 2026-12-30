import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Choose how the tank starts. `low` keeps software rendering in CI bearable. */
async function start(page: Page, view: object = { renderer: '3d', quality: 'low' }) {
  await page.addInitScript((text) => {
    if (!localStorage.getItem('latency-aquarium:view')) localStorage.setItem('latency-aquarium:view', text);
  }, JSON.stringify(view));
  await page.goto('/');
  await expect(page.getByText('Filling the tank…')).toBeHidden({ timeout: 45_000 });
}

const tank = (page: Page) => page.locator('.tank');
const position = async (page: Page) => Number(await page.getByLabel('Timeline position').inputValue());
const openView = (page: Page) => page.getByRole('button', { name: 'View', exact: true }).click();
const boxes = (page: Page) =>
  page.locator('.fish-labels button[data-shown=true]').evaluateAll((all) =>
    all.map((e) => {
      const { x, y, width } = e.getBoundingClientRect();
      return { x: x + width / 2, y };
    }),
  );
/** Let the page draw. Unlike a fixed wait, this also holds on a slow machine. */
const frames = (page: Page, count = 5) =>
  page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
  }, count);
const spread = async (page: Page) => {
  const xs = (await boxes(page)).map((b) => b.x);
  return Math.max(...xs) - Math.min(...xs);
};

/** Brightness and contrast of a picture or of the middle of a video, decoded by the browser. */
const inspect = (page: Page, data: Buffer, type: string) =>
  page.evaluate(
    async ([base64, mime]) => {
      const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: mime });
      const url = URL.createObjectURL(blob);
      let source: HTMLImageElement | HTMLVideoElement;
      let size: [number, number];
      if (mime.startsWith('video')) {
        const video = document.createElement('video');
        video.muted = true;
        video.src = url;
        await video.play();
        await new Promise((r) => setTimeout(r, 1500));
        video.pause();
        source = video;
        size = [video.videoWidth, video.videoHeight];
      } else {
        const image = new Image();
        image.src = url;
        await image.decode();
        source = image;
        size = [image.naturalWidth, image.naturalHeight];
      }
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(source, 0, 0, 64, 64);
      URL.revokeObjectURL(url);
      const { data: pixels } = ctx.getImageData(0, 0, 64, 64);
      const light: number[] = [];
      for (let i = 0; i < pixels.length; i += 4) light.push((pixels[i]! + pixels[i + 1]! + pixels[i + 2]!) / 3);
      const mean = light.reduce((a, b) => a + b) / light.length;
      const deviation = Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length);
      return { size, mean, deviation };
    },
    [data.toString('base64'), type] as const,
  );

async function save(page: Page, button: RegExp) {
  const pending = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: button }).click();
  return readFile(await (await pending).path());
}

test('starts in 3D without errors and labels every fish', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  await start(page);
  await expect(tank(page)).toHaveAttribute('data-renderer', '3d');
  await expect(page.locator('.fish-labels button[data-shown=true]')).toHaveCount(6);
  expect(problems).toEqual([]);
});

test('uses 2D when the browser has no WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : Reflect.apply(original, this, [kind, ...rest]);
    } as typeof original;
  });
  await start(page);
  await expect(tank(page)).toHaveAttribute('data-renderer', '2d');
  await openView(page);
  await expect(page.getByRole('button', { name: '3D', exact: true })).toBeDisabled();
  await expect(page.getByText(/does not offer WebGL/)).toBeVisible();
});

test('leaves 3D to the viewer when graphics run on the processor', async ({ playwright }) => {
  const browser = await playwright.chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  await start(page, {});
  await expect(tank(page)).toHaveAttribute('data-renderer', '2d');
  await openView(page);
  await expect(page.getByText(/No graphics hardware was found/)).toBeVisible();
  await expect(page.getByRole('button', { name: '3D', exact: true })).toBeEnabled();
  await browser.close();
});

test('continues in 2D when the graphics context is lost', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^Latency Spike/ }).click();
  await page.locator('.targets').getByRole('button', { name: /^Database/ }).click();
  await page.locator('.tank canvas').evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(),
  );
  await expect(tank(page)).toHaveAttribute('data-renderer', '2d');
  await expect(page.locator('.notice')).toContainText('Showing the 2D view instead');
  await expect(page.getByRole('heading', { name: 'Database' })).toBeVisible();
  const before = await position(page);
  await expect.poll(() => position(page)).toBeGreaterThan(before);
});

test('switching the renderer keeps time and selection, and frees the graphics memory', async ({ page }) => {
  await page.addInitScript(() => {
    const live = { textures: 0, buffers: 0, programs: 0, framebuffers: 0 };
    Object.assign(window, { gpu: live });
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const [key, name] of [['textures', 'Texture'], ['buffers', 'Buffer'], ['programs', 'Program'], ['framebuffers', 'Framebuffer']] as const) {
      for (const [verb, step] of [['create', 1], ['delete', -1]] as const) {
        const original = proto[verb + name]!;
        proto[verb + name] = function (...args) {
          if (verb === 'create' || args[0]) live[key] += step;
          return original.apply(this, args);
        };
      }
    }
  });
  const gpu = () => page.evaluate(() => ({ ...(window as unknown as { gpu: Record<string, number> }).gpu }));
  await start(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('.targets').getByRole('button', { name: /^Cache/ }).click();
  const held = await position(page);
  const used = await gpu();
  const context = await page.locator('.tank canvas').evaluateHandle((c: HTMLCanvasElement) => c.getContext('webgl2')!);
  expect(used.textures).toBeGreaterThan(10);

  await openView(page);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(tank(page)).toHaveAttribute('data-renderer', '2d');
  await expect(page.getByText('Filling the tank…')).toBeHidden();
  const left = await gpu();
  await test.info().attach('gpu.json', { body: JSON.stringify({ used, left }) });
  // Everything of ours is deleted. What remains is internal to Three.js (empty
  // placeholder textures, a shared shadow program) and goes with the context.
  expect(left.buffers).toBe(0);
  expect(left.textures).toBeLessThanOrEqual(4);
  expect(left.programs).toBeLessThanOrEqual(1);
  expect(left.framebuffers).toBeLessThanOrEqual(3);
  expect(await context.evaluate((gl) => gl.isContextLost())).toBe(true);

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(tank(page)).toHaveAttribute('data-renderer', '3d');
  await expect(page.locator('.fish-labels button[data-shown=true]').first()).toBeAttached({ timeout: 45_000 });
  expect(await position(page)).toBe(held);
  await expect(page.getByRole('heading', { name: 'Cache' })).toBeVisible();
});

test('a click on a fish selects it and flies to it; reset goes back', async ({ page }) => {
  await start(page);
  await openView(page);
  await page.getByRole('switch', { name: 'Reduce motion' }).check();
  await page.keyboard.press('Escape');
  await frames(page);
  const wide = await boxes(page);
  const canvas = page.locator('.tank canvas');
  let found = false;
  // The body is right next to its label.
  for (const { x, y } of wide) {
    for (const up of [25, 45, 65, -45, -65, -85]) {
      await page.mouse.move(x, y - up);
      found = (await canvas.getAttribute('data-pointer')) === 'true';
      if (!found) continue;
      await page.mouse.click(x, y - up);
      break;
    }
    if (found) break;
  }
  expect(found).toBe(true);
  await expect(page.getByRole('heading', { name: 'Latest attempts' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Focus selected fish' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => JSON.stringify(await boxes(page))).not.toBe(JSON.stringify(wide));

  await page.getByRole('button', { name: 'Reset camera' }).click();
  await expect(page.getByRole('button', { name: 'Focus selected fish' })).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await boxes(page)).length).toBe(6);
});

test('zoom has limits and can be reset', async ({ page }) => {
  await start(page);
  await openView(page);
  await page.getByRole('switch', { name: 'Reduce motion' }).check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pause' }).click();
  // The fish take their resting places with the next drawn frame.
  await frames(page);
  const home = await spread(page);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => spread(page)).toBeLessThan(home - 10);
  for (let i = 0; i < 12; i++) await page.keyboard.press('-');
  await frames(page);
  expect(await spread(page)).toBeGreaterThan(home * 0.5);
  await page.getByRole('button', { name: 'Reset camera' }).click();
  await expect.poll(async () => Math.abs((await spread(page)) - home)).toBeLessThan(3);
});

test('reduced motion holds the fish still in 3D', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: /^Stable Network/ }).click();
  // Fish without a first measurement rest elsewhere and move once it arrives.
  await expect(page.locator('.fish-labels button[data-condition=steady]')).toHaveCount(6);
  await openView(page);
  await page.getByRole('switch', { name: 'Reduce motion' }).check();
  await expect(page.getByRole('switch', { name: 'Slow camera drift' })).toBeDisabled();
  await page.keyboard.press('Escape');
  // The fish take their resting places in one step, with the next drawn frame.
  await frames(page);
  const before = await boxes(page);
  expect(before).toHaveLength(6);
  await page.waitForTimeout(1200);
  await frames(page);
  const after = await boxes(page);
  expect(after).toHaveLength(6);
  before.forEach((b, i) => {
    expect(Math.abs(b.y - after[i]!.y)).toBeLessThan(2);
    expect(Math.abs(b.x - after[i]!.x)).toBeLessThan(2);
  });
});

test('quality can be changed and is remembered', async ({ page }) => {
  await start(page);
  const pixels = () => page.locator('.tank canvas').evaluate((c: HTMLCanvasElement) => c.width * c.height);
  const low = await pixels();
  await openView(page);
  await page.getByRole('group', { name: 'Quality' }).getByRole('button', { name: 'Medium' }).click();
  await expect.poll(pixels).toBeGreaterThan(low);
  await page.reload();
  await openView(page);
  await expect(page.getByRole('group', { name: 'Quality' }).getByRole('button', { name: 'Medium' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('seeking updates the fish at once, keeps the selection and shows gaps', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: /^Intermittent Connection/ }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  const seek = (ms: number) => page.getByLabel('Timeline position').fill(String(ms));
  const fish = (name: string) => page.locator('.fish-labels button', { hasText: name });
  await page.locator('.targets').getByRole('button', { name: /^Offsite backup/ }).click();
  await seek(5_000);
  await expect(fish('Offsite backup')).toHaveAttribute('data-condition', 'steady');
  await seek(55_000);
  await expect(fish('Offsite backup')).toHaveAttribute('data-condition', 'nodata');
  await expect(fish('Offsite backup')).toContainText('No data');
  await expect(fish('Mail relay')).toHaveAttribute('data-condition', 'offline');
  await expect(page.getByRole('heading', { name: 'Offsite backup' })).toBeVisible();
  // Data time stands still while paused, whatever the water does.
  await page.waitForTimeout(500);
  expect(await position(page)).toBe(55_000);
  await seek(5_000);
  await expect(fish('Offsite backup')).toHaveAttribute('data-condition', 'steady');
});

test('cinematic mode hides the panels; C and Escape bring them back', async ({ page }) => {
  await start(page);
  const panel = page.getByRole('heading', { name: 'In the tank' });
  await page.keyboard.press('c');
  await expect(panel).toBeHidden();
  await expect(page.getByText(/6 targets/)).toBeVisible();
  await expect(page.getByText('Simulated data. Nothing is being measured.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: 'Cinematic mode' }).click();
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(panel).toBeVisible();
});

test('the 3D picture and clip show the scene and keep names private', async ({ page }) => {
  test.setTimeout(120_000);
  // Remember every text drawn into an export.
  await page.addInitScript(() => {
    const texts = new Set<string>();
    Object.assign(window, { drawn: texts });
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      texts.add(text);
      return original.call(this, text, ...rest);
    };
  });
  await start(page);
  const session = {
    format: 'latency-aquarium/session', version: 1, source: 'live', anonymized: false,
    startedAt: 1_700_000_000_000, durationMs: 60_000,
    targets: [{ id: 'x', name: 'Secret NAS', host: '10.1.2.3', port: 445, intervalMs: 1000 }],
    samples: Array.from({ length: 60 }, (_, i) => ({ targetId: 'x', t: i * 1000, status: 'ok', connectMs: 12 })),
  };
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByLabel('Session file').setInputFiles({
    name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(session)),
  });
  // Reading the file takes a moment; until then the six demo fish are still there.
  await expect(page.locator('.fish-labels button')).toHaveCount(1);
  await expect(page.locator('.fish-labels button')).toContainText('Secret NAS');
  await page.getByRole('button', { name: 'Share' }).click();

  const png = await save(page, /PNG/);
  await test.info().attach('scene.png', { body: png, contentType: 'image/png' });
  const picture = await inspect(page, png, 'image/png');
  expect(Math.max(...picture.size)).toBe(1920);
  expect(picture.mean).toBeGreaterThan(25);
  expect(picture.deviation).toBeGreaterThan(8);

  const webm = await save(page, /WebM/);
  const clip = await inspect(page, webm, 'video/webm');
  expect(Math.max(...clip.size)).toBe(1280);
  expect(clip.mean).toBeGreaterThan(25);
  expect(clip.deviation).toBeGreaterThan(8);

  const drawn = await page.evaluate(() => [...(window as unknown as { drawn: Set<string> }).drawn]);
  expect(drawn.join(' ')).toContain('Target 1');
  expect(drawn.join(' ')).not.toMatch(/Secret|10\.1\.2\.3/);
});

for (const [width, height] of [[360, 740], [390, 844], [820, 1180], [1024, 700], [1920, 1080]] as const) {
  test(`fits a ${width}x${height} window without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBe(0);
    await openView(page);
    const panel = (await page.locator('.popover-panel').boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(await overflow()).toBe(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await expect(page.getByRole('button', { name: 'Exit' })).toBeInViewport();
    expect(await overflow()).toBe(0);
  });
}

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`fish labels keep clear of the view controls and each other at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem('latency-aquarium:guide', 'done'));
    await start(page);
    // Labels glide to their places, so touch them only where they settle.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const ms of [6_000, 31_000, 60_000]) {
      await page.getByLabel('Timeline position').fill(String(ms));
      await frames(page, 3);
      const collisions = await page.evaluate(() => {
        const box = (e: Element) => ({ name: e.textContent!, ...(e.getBoundingClientRect().toJSON() as DOMRect) });
        const labels = [...document.querySelectorAll('.fish-labels button[data-shown=true]')].map(box);
        const all = [...labels, { ...box(document.querySelector('.camera-tools')!), name: 'view controls' }];
        return all.flatMap((a, i) =>
          all
            .slice(i + 1)
            .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
            .map((b) => `${a.name} / ${b.name}`),
        );
      });
      expect(collisions).toEqual([]);
    }
  });
}

test('the view controls explain themselves to the keyboard', async ({ page }) => {
  await start(page);
  const reset = page.getByRole('button', { name: 'Reset camera' });
  await expect(reset.locator('.tip')).toBeHidden();
  await page.getByRole('button', { name: 'Zoom out' }).focus();
  await page.keyboard.press('Tab');
  await expect(reset).toBeFocused();
  await expect(reset.locator('.tip')).toBeVisible();
  await expect(reset.locator('.tip')).toHaveText('Reset camera0');
});
