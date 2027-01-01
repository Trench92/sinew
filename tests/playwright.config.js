import { defineConfig } from '@playwright/test';

// PORT and --output let separate parts of the suite run side by side.
const PORT = Number(process.env.PORT ?? 4173);
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: `http://127.0.0.1:${PORT}/sinew/`, locale: 'en-GB', timezoneId: 'Europe/London', actionTimeout: 5000, serviceWorkers: 'block' };

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  webServer: { command: 'node serve.js', port: PORT, env: { PORT: String(PORT) }, reuseExistingServer: false },
  projects: [
    { name: 'rules', testMatch: /(rules|store|shipped)\.spec\.js/ },
    { name: 'chromium', testMatch: /screens-.*\.spec\.js/, use: { ...phone, browserName: 'chromium' } },
    { name: 'offline', testMatch: /offline\.spec\.js/, use: { ...phone, serviceWorkers: 'allow', browserName: 'chromium' } },
    { name: 'offline-webkit', testMatch: /offline\.spec\.js/, use: { ...phone, serviceWorkers: 'allow', browserName: 'webkit' } },
    { name: 'webkit', testMatch: /screens-.*\.spec\.js/, use: { ...phone, browserName: 'webkit' } },
  ],
});
