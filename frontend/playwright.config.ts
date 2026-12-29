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
  // The backend records one session at a time, so live tests must not overlap.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Set PLAYWRIGHT_CHANNEL=chrome or msedge to use an installed browser.
    channel: process.env.PLAYWRIGHT_CHANNEL,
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
