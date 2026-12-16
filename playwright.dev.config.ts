import { defineConfig } from '@playwright/test';

// Runs against the Vite dev server: the placement tool exists only in development.
export default defineConfig({
  testDir: './tests/dev',
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: process.env.PW_CHROME_PATH || undefined },
  },
  webServer: { command: 'npx vite --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: true, timeout: 60_000 },
});
