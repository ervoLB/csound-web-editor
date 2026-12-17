import { defineConfig, devices } from '@playwright/test';

export const SUBPATH = '/csound-web-editor/';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5211', launchOptions: { args: ['--autoplay-policy=user-gesture-required'] } },
    },
  ],
  webServer: [
    {
      command: `npm run build:demo && npx vite preview --port 5211 --strictPort --base ${SUBPATH}`,
      url: `http://localhost:5211${SUBPATH}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
