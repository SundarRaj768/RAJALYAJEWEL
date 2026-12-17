import { defineConfig, devices } from '@playwright/test';

// Uses a locally installed Chrome when PW_CHROME_PATH is set
// (e.g. /usr/bin/google-chrome); otherwise Playwright's own Chromium
// (install it once with `npx playwright install chromium`).
const executablePath = process.env.PW_CHROME_PATH || undefined;
const launchOptions = {
  executablePath,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // a fake camera for the live try-on test (tests/global-setup.ts makes the video); the browser's own prompt is skipped
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=tests/fixtures/face.y4m'],
};

export default defineConfig({
  testDir: './tests',
  testIgnore: '**/dev/**',
  globalSetup: './tests/global-setup.ts',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    launchOptions,
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, launchOptions } },
    { name: 'mobile', use: { ...devices['Pixel 7'], launchOptions } },
  ],
});
