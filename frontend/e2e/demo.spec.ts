import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const position = async (page: import('@playwright/test').Page) =>
  Number(await page.getByLabel('Timeline position').inputValue());

test('opens in demo mode, playing, clearly marked as simulated', async ({ page }) => {
  await expect(page.getByText('Simulated data. Nothing is being measured.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  const before = await position(page);
  await expect.poll(() => position(page)).toBeGreaterThan(before + 300);
});

test('demo works with the network cut off and sends no requests', async ({ page, context }) => {
  await expect(page.getByText('Filling the tank…')).toBeHidden({ timeout: 45_000 });
  await context.setOffline(true);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  for (const name of ['Stable Network', 'Intermittent Connection', 'Network Recovery', 'Latency Spike']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect.poll(() => position(page)).toBeGreaterThan(100);
  }
  expect(requests).toEqual([]);
});

test('pause, seek, resume and reset', async ({ page }) => {
  await page.getByRole('button', { name: 'Pause' }).click();
  const slider = page.getByLabel('Timeline position');
  const held = await position(page);
  await page.waitForTimeout(400);
  expect(await position(page)).toBe(held);

  // The database is slow in the middle of the default scenario.
  await page.getByRole('button', { name: 'Next problem' }).click();
  await slider.focus();
  await page.keyboard.press('End');
  await expect.poll(() => position(page)).toBe(90_000);
  await page.keyboard.press('Home');
  await expect.poll(() => position(page)).toBe(0);
  await page.getByRole('button', { name: 'Next problem' }).click();
  await slider.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('button', { name: /^Database.*Very slow/ })).toBeVisible();

  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('button', { name: '4x' }).click();
  const start = await position(page);
  await expect.poll(() => position(page)).toBeGreaterThan(start + 2000);

  await page.getByRole('button', { name: 'Reset to start' }).click();
  await expect.poll(() => position(page)).toBe(0);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('clicking a fish in 2D opens its details; Escape closes them', async ({ page }) => {
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.getByRole('switch', { name: 'Reduce motion' }).check();
  await page.keyboard.press('Escape');
  await expect(page.locator('.tank')).toHaveAttribute('data-renderer', '2d');
  const tank = page.getByRole('img', { name: /Aquarium/ });
  const box = (await tank.boundingBox())!;
  // Sweep the tank until the pointer cursor reports a fish.
  let found = false;
  for (let y = 0.2; y < 0.8 && !found; y += 0.06) {
    for (let x = 0.1; x < 0.95 && !found; x += 0.08) {
      await tank.hover({ position: { x: box.width * x, y: box.height * y } });
      found = (await tank.getAttribute('data-pointer')) === 'true';
      if (found) await tank.click({ position: { x: box.width * x, y: box.height * y } });
    }
  }
  expect(found).toBe(true);
  await expect(page.getByText('TCP connect time')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Latest attempts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'In the tank' })).toBeVisible();
});

test('reduced motion follows the system setting and can be overridden', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  const openView = () => page.getByRole('button', { name: 'View', exact: true }).click();
  await openView();
  const toggle = page.getByRole('switch', { name: 'Reduce motion' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.reload();
  await openView();
  await expect(toggle).not.toBeChecked();
  await context.close();
});

test('explains why the fish stand still and offers to turn motion on', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const hint = page.getByText(/animations are off in your system settings/);
  const app = page.locator('.app');
  await page.goto('/');
  await expect(hint).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: 'Turn motion on' }).click();
  await expect(hint).toBeHidden();
  await expect(app).toHaveAttribute('data-reduced-motion', 'false');
  await page.reload();
  await expect(app).toHaveAttribute('data-reduced-motion', 'false');
  await expect(hint).toBeHidden();

  // The other answer is remembered as well.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Keep still' }).click();
  await page.reload();
  await expect(app).toHaveAttribute('data-reduced-motion', 'true');
  await expect(hint).toBeHidden();
  await context.close();
});

test('problems are listed as text and lead to their moment', async ({ page }) => {
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: /^Public API, slow/ }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(15_000);
  await expect(page.getByRole('button', { name: /^Public API.*Slower than usual/ })).toBeVisible();
});

test('N and P move between problems, but not while typing', async ({ page }) => {
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.keyboard.press('n');
  await expect.poll(() => position(page)).toBeGreaterThan(5_000);
  const first = await position(page);
  await page.keyboard.press('n');
  await expect.poll(() => position(page)).toBeGreaterThan(first);
  await page.keyboard.press('p');
  await expect.poll(() => position(page)).toBe(first);

  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await page.getByLabel(/^Name/).fill('');
  await page.getByLabel(/^Name/).pressSequentially('pnp');
  await expect(page.getByLabel(/^Name/)).toHaveValue('pnp');
});
