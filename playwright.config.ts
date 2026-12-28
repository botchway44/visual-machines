import { defineConfig, devices } from '@playwright/test'

// The tests run against the built site in out/, so run pnpm build first.
const port = Number(process.env.E2E_PORT ?? 4391)

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // no second tries: a test that only passes sometimes has something to say
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: `node tests/e2e/serve.mjs ${port}`, url: `http://127.0.0.1:${port}` },
})
