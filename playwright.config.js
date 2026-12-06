const { defineConfig, devices } = require('@playwright/test');

const PORT = 3100;

module.exports = defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: 'npm run build && node server.js',
    url: `http://127.0.0.1:${PORT}/api/session`,
    env: { PORT: String(PORT), DATA_FILE: 'test-results/e2e-applications.json', TEST_HOOKS: '1', SESSION_SECRET: 'playwright-test-session-secret', HOST: '', PLAID_CLIENT_ID: '', PLAID_SECRET: '', PLAID_ENV: 'sandbox' },
    reuseExistingServer: false,
    timeout: 60000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
