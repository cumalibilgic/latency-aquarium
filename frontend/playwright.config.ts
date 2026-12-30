import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 8799;
const backend = resolve(import.meta.dirname, '../backend');
const venvPython = [
  join(backend, '.venv', 'Scripts', 'python.exe'),
  join(backend, '.venv', 'bin', 'python'),
].find(existsSync);

export default defineConfig({
  testDir: 'e2e',
  // Files run side by side. The backend records one session at a time, so
  // everything that measures belongs in live.spec.ts, which runs in order.
  workers: process.env.CI ? 1 : 3,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  // Software rendering in CI needs its time.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Set PLAYWRIGHT_CHANNEL=chrome or msedge to use an installed browser.
    channel: process.env.PLAYWRIGHT_CHANNEL,
    launchOptions: {
      args: process.env.CI
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : ['--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
    },
    contextOptions: { reducedMotion: 'no-preference' },
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `"${venvPython ?? 'python'}" -m latency_aquarium`,
    cwd: backend,
    url: `http://127.0.0.1:${PORT}/api/health`,
    env: {
      LATENCY_AQUARIUM_PORT: String(PORT),
      LATENCY_AQUARIUM_DB: join(tmpdir(), `latency-aquarium-e2e-${Date.now()}.sqlite3`),
    },
  },
});
