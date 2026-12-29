import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const PRIVATE_SESSION = JSON.stringify({
  format: 'latency-aquarium/session',
  version: 1,
  source: 'live',
  anonymized: false,
  startedAt: 1_700_000_000_000,
  durationMs: 60_000,
  targets: [{ id: 'x', name: 'Secret NAS', host: 'nas.home.lan', port: 445, intervalMs: 1000 }],
  samples: Array.from({ length: 60 }, (_, i) => ({
    targetId: 'x',
    t: i * 1000,
    status: i > 20 && i < 30 ? 'timeout' : 'ok',
    connectMs: i > 20 && i < 30 ? null : 12,
  })),
});

async function open(page: Page, content: string) {
  await page.getByRole('button', { name: 'History' }).click();
  await page
    .getByLabel('Session file')
    .setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(content) });
}

async function save(page: Page, button: RegExp) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const download = await pending;
  return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
}

test('opens a session file and shares it without names by default', async ({ page }) => {
  await page.goto('/');
  await open(page, PRIVATE_SESSION);
  await expect(page.getByText('Opened from a file')).toBeVisible();
  await expect(page.locator('.targets').getByRole('button', { name: /^Secret NAS/ })).toBeVisible();

  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('switch', { name: /Hide names/ })).toBeChecked();
  const json = await save(page, /JSON/);
  expect(json.name).toMatch(/^latency-aquarium-session-.*\.json$/);
  const text = json.data.toString();
  expect(text).not.toMatch(/Secret|nas\.home/);
  expect(JSON.parse(text)).toMatchObject({ source: 'live', anonymized: true });

  const png = await save(page, /PNG/);
  await test.info().attach('anonymized.png', { body: png.data, contentType: 'image/png' });
  expect(png.data.subarray(1, 4).toString()).toBe('PNG');
  expect(png.data.length).toBeGreaterThan(50_000);
});

test('explains why a broken file cannot be opened', async ({ page }) => {
  await page.goto('/');
  await open(page, '{"format":"something-else"}');
  await expect(page.locator('.notice')).toContainText('not a Latency Aquarium session file');
  await expect(page.getByText('Simulated data. Nothing is being measured.')).toBeVisible();
});

test('records a clip and discards it when the tank changes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Share' }).click();
  const clip = await save(page, /WebM/);
  expect(clip.name).toMatch(/demo.*\.webm$/);
  // EBML header, the start of every WebM file.
  expect(clip.data.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  expect(clip.data.length).toBeGreaterThan(50_000);

  await page.getByRole('button', { name: /WebM/ }).click();
  await expect(page.getByRole('button', { name: 'Recording…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Stable Network/ }).click();
  await expect(page.getByText('No clip was saved')).toBeVisible();
});
