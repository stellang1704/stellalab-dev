import { defineConfig, devices } from '@playwright/test';

// Set BASE_URL to run the same suite against a deployed site instead of the local production preview.
const baseURL = process.env.BASE_URL || 'http://localhost:4173';

// Headless Chromium renders WebGL with SwiftShader; allow it so the 3D routes exercise the real scene pipeline.
const softwareGlArgs = [
  '--disable-extensions',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--ignore-gpu-blocklist',
];

const viewport = { width: 1366, height: 768 };

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  timeout: 300_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    viewport,
    trace: 'retain-on-failure',
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --strictPort',
        url: 'http://localhost:4173',
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport,
        launchOptions: { args: softwareGlArgs },
      },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport },
    },
  ],
});
