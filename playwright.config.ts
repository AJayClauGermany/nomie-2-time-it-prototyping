import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  timeout: 25_000,
  expect: { timeout: 6_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    timezoneId: 'Europe/Berlin',
    locale: 'en-GB',
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    // What differs on a large screen is only the layout, so only that runs twice.
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, testMatch: /screens\.spec/ },
  ],
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
})
