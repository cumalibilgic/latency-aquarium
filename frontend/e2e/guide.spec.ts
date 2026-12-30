import { expect, test, type Page } from '@playwright/test';

const guide = (page: Page) => page.getByRole('region', { name: 'Introduction' });
const next = (page: Page) => page.getByRole('button', { name: 'Next problem' });
const position = async (page: Page) => Number(await page.getByLabel('Timeline position').inputValue());

async function visit(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Filling the tank…')).toBeHidden({ timeout: 45_000 });
}

test('leads a first visit to a problem with the keyboard alone, then stays away', async ({ page }) => {
  await visit(page);
  await expect(guide(page)).toContainText('Each fish is a service');
  // It offers help, but does not take over.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

  await page.getByRole('button', { name: 'Show me a problem' }).focus();
  await page.keyboard.press('Enter');
  await expect(guide(page)).toContainText('Database slows down');
  // The slider follows with the next drawn frame.
  await expect.poll(() => position(page)).toBeGreaterThanOrEqual(9_000);
  await expect(page.getByRole('button', { name: 'Got it' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(guide(page)).toBeHidden();
  await expect(next(page)).toBeFocused();

  await page.reload();
  await expect(next(page)).toBeEnabled();
  await expect(guide(page)).toBeHidden();
});

test('can be declined, and opened again later', async ({ page }) => {
  await visit(page);
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(guide(page)).toBeHidden();
  await page.reload();
  await expect(next(page)).toBeEnabled();
  await expect(guide(page)).toBeHidden();

  // It needs a scenario with a problem to show.
  await page.getByRole('button', { name: 'Stable Network' }).click();
  await page.getByRole('button', { name: 'Introduction' }).click();
  await expect(guide(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Latency Spike' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(guide(page)).toBeHidden();
});

test('follows someone who finds the problem on their own', async ({ page }) => {
  await visit(page);
  await page.keyboard.press('n');
  await expect(guide(page)).toContainText('Database slows down');
  await page.getByRole('button', { name: 'Network Recovery' }).click();
  await expect(guide(page)).toBeHidden();
});

test('next problem says where it goes, and starts over after the last one', async ({ page }) => {
  await visit(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Not now' }).click();
  const starts: number[] = [];
  for (let i = 0; i < 4; i++) {
    const announced = await next(page).locator('span').textContent();
    await next(page).click();
    await expect(page.getByLabel('Position', { exact: true })).toContainText(announced!);
    const [minutes, seconds] = announced!.split(':').map(Number);
    await expect.poll(async () => Math.floor((await position(page)) / 1000)).toBe(minutes! * 60 + seconds!);
    starts.push(await position(page));
  }
  expect(starts[1]).toBeGreaterThan(starts[0]!);
  expect(starts[2]).toBeGreaterThan(starts[1]!);
  expect(starts[3]).toBe(starts[0]);
});

test('holds still when motion is reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page);
  await expect(guide(page)).toBeVisible();
  const running = () =>
    page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  await expect.poll(running).toBe(0);
});

for (const [width, height] of [[360, 740], [390, 844], [1280, 720], [1440, 900]] as const) {
  test(`keeps tank, introduction and timeline readable at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await visit(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const [card, tank] = [await box('.guide'), await box('.stage')];
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
    // Below the tank on a phone, a small corner of it elsewhere.
    const covered = Math.max(0, tank.y + tank.height - card.y) * card.width;
    expect(covered / (tank.width * tank.height)).toBeLessThan(width < 560 ? 0.001 : 0.2);

    const overlaps = (selector: string) =>
      page.locator(selector).evaluateAll((all) => {
        const boxes = all
          .filter((e) => getComputedStyle(e).visibility !== 'hidden')
          .map((e) => ({ text: e.textContent, ...e.getBoundingClientRect().toJSON() }) as DOMRect & { text: string });
        return boxes.flatMap((a, i) =>
          boxes
            .slice(i + 1)
            .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom - 1)
            .map((b) => `${a.text} / ${b.text}`),
        );
      });
    for (const ms of [0, 14_000, 15_500, 44_000, 90_000]) {
      await page.getByLabel('Timeline position').fill(String(ms));
      await expect(page.locator('.playhead b')).toHaveText(`${Math.floor(ms / 60_000)}:${String((ms / 1000 | 0) % 60).padStart(2, '0')}`);
      expect(await overlaps('.ticks span, .playhead b')).toEqual([]);
    }
    expect(await overlaps('.lane-names li')).toEqual([]);
    await expect(page.locator('.lane-names li')).toHaveCount(6);
    await expect(page.locator('.lane-names li').last()).toContainText('Offsite backup');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}
