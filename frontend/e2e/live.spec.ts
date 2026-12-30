import { createServer, type AddressInfo, type Server } from 'node:net';
import { expect, test } from '@playwright/test';

const listen = (port = 0) =>
  new Promise<Server>((resolve, reject) => {
    const server = createServer((socket) => socket.on('error', () => {}).destroy());
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
const close = (server: Server) => new Promise((resolve) => server.close(resolve));

test('measures a local target, survives an outage, and replays it from history', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let server = await listen();
  const { port } = server.address() as AddressInfo;

  await page.goto('/');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(page.getByText('Nothing is being measured yet')).toBeVisible();
  await page.getByLabel('Hostname or IP').fill('http://127.0.0.1');
  await page.getByLabel('TCP port').fill(String(port));
  await page.getByRole('button', { name: 'Add target' }).click();
  await expect(page.getByText(/Enter a hostname or an IP address/)).toBeVisible();

  await page.getByLabel('Hostname or IP').fill('127.0.0.1');
  await page.getByLabel(/^Name/).fill('Local server');
  await page.getByLabel('Measure every').selectOption('1');
  await page.getByRole('button', { name: 'Add target' }).click();
  await expect(page.getByRole('checkbox', { name: /Local server/ })).toBeChecked();

  await page.getByRole('button', { name: 'Start measuring' }).click();
  const target = page.locator('.targets').getByRole('button', { name: /^Local server/ });
  await expect(target).toContainText('ms');
  await expect(target).toContainText('Steady');

  await close(server);
  await expect(target).toContainText('Connection refused', { timeout: 15_000 });
  server = await listen(port);
  await expect(target).toContainText('Recovering', { timeout: 15_000 });

  // Look back while measuring continues, then return.
  await page.getByRole('button', { name: 'Previous problem' }).click();
  await expect(page.getByText('Measuring continues in the background')).toBeVisible();
  await page.getByRole('button', { name: 'Return to live' }).click();
  await expect(page.getByRole('button', { name: 'Live', pressed: true }).last()).toBeVisible();

  // A reload rejoins the running session with its past intact.
  await page.reload();
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await expect(page.getByText('1 problem', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Stop measuring' }).click();
  await expect(page.getByText(/saved in History/)).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByRole('button', { name: /Local server.*attempts failed/ }).click();
  await expect(page.getByText('Recorded on this computer')).toBeVisible();
  await page.getByRole('button', { name: 'Next problem' }).click();
  await expect(target).toContainText('Connection refused');

  await close(server);
  expect(errors).toEqual([]);
});

test('contacts nothing before Start, and says what Start will do', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && writes.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.goto('/');
  await page.getByRole('button', { name: 'Set up live monitoring' }).click();
  // The other test may have left its target behind.
  const example = page.getByRole('button', { name: 'Fill in this app as an example' });
  await expect(page.getByRole('heading', { name: 'Add a target' })).toBeVisible();
  const remove = page.getByRole('button', { name: /^Remove / });
  for (let left = await remove.count(); left > 0; left--) {
    await remove.first().click();
    await expect(remove).toHaveCount(left - 1);
  }
  await expect(page.getByText('Nothing is contacted before that.')).toBeVisible();
  writes.length = 0;

  await example.click();
  await expect(page.getByLabel('Hostname or IP')).toHaveValue('127.0.0.1');
  await expect(page.getByLabel('TCP port')).toHaveValue(new URL(page.url()).port);
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: 'Add target' }).click();
  const choice = page.getByRole('checkbox', { name: /This app/ });
  await expect(choice).toBeChecked();
  await expect(page.getByText('Connects to This app, up to 60 times a minute, until you stop.')).toBeVisible();
  await choice.uncheck();
  await expect(page.getByRole('button', { name: /^Start measuring/ })).toBeDisabled();
  // Adding a target stores it. Only Start begins a session.
  expect(writes).toEqual(['POST /api/targets']);

  await page.getByText('What is measured and stored?').click();
  await expect(page.getByText('This is not a ping', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Remove This app' }).click();
  await expect(example).toBeVisible();
});

test('does not call the target list empty before it has arrived', async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/targets', async (route) => {
    await held;
    await route.fulfill({ json: [{ id: 'a', name: 'Saved router', host: '127.0.0.1', port: 9, intervalMs: 5000 }] });
  });
  await page.goto('/');
  const asked = page.waitForRequest('**/api/targets');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await asked;
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(page.getByText('Nothing is contacted before that.')).toBeHidden();
  answer();
  await expect(page.getByRole('checkbox', { name: /Saved router/ })).toBeChecked();
});
