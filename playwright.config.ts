import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Set PW_BASE_URL (e.g. https://<project>.web.app/) to test a deployed site instead of a local build. */
const LIVE_URL = process.env.PW_BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: LIVE_URL ?? `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Safari's engine with iPhone viewport, touch and user agent: closest to the real target.
    { name: 'iphone-webkit', use: { ...devices['iPhone 14'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  // Test the production build (service worker, lazy chunks, CSS layering) rather than the dev server.
  webServer: LIVE_URL
    ? undefined
    : {
        command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}/`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
