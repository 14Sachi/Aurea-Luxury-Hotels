import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['PORT'] ?? '3000');
const baseURL = process.env['PLAYWRIGHT_BASE_URL'] ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,
  reporter: process.env['CI']
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env['PLAYWRIGHT_BASE_URL']
    ? undefined
    : {
        command: 'npm start',
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env['CI'],
        timeout: 60_000,
        env: {
          NODE_ENV: process.env['NODE_ENV'] ?? 'production',
          STRICT_ENV: process.env['STRICT_ENV'] ?? 'true',
          PORT: String(port),
          FRONTEND_ORIGIN: process.env['FRONTEND_ORIGIN'] ?? baseURL,
          DATABASE_URL: process.env['DATABASE_URL'] ?? '',
          JWT_SECRET: process.env['JWT_SECRET'] ?? '',
          DEMO_LOGIN_ENABLED: process.env['DEMO_LOGIN_ENABLED'] ?? 'true',
        },
      },
});
