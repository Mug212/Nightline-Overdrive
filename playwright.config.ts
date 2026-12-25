import { defineConfig } from '@playwright/test';

// A real GPU makes the suite several times faster. Set PW_SOFTWARE=1 on machines without one.
const gpu = process.platform === 'win32' && !process.env.PW_SOFTWARE;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:5173/',
    channel: process.env.PW_CHANNEL ?? 'chromium',
    launchOptions: { args: gpu ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] : [] },
  },
  // Vite allows one dev server per project, so reuse yours when it is already running.
  webServer: { command: 'npx vite --port 5173 --strictPort', url: 'http://localhost:5173/', reuseExistingServer: true },
});
