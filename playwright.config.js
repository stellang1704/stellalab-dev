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

const smokeViewport = { width: 1366, height: 768 };

const ENGINES = [
  { name: 'chromium', device: devices['Desktop Chrome'], launchOptions: { args: softwareGlArgs } },
  { name: 'firefox', device: devices['Desktop Firefox'] },
  { name: 'webkit', device: devices['Desktop Safari'] },
];

// Viewport matrix from docs/specs/e2e-cross-platform-test-suite.md. Desktop and laptop setups are P0; mobile and tablet are P1.
const VIEWPORTS = [
  { tier: 'P0', size: '1366x768', width: 1366, height: 768, deviceScaleFactor: 1, hasTouch: false },
  { tier: 'P0', size: '1536x864', width: 1536, height: 864, deviceScaleFactor: 1.25, hasTouch: false },
  { tier: 'P0', size: '1440x900', width: 1440, height: 900, deviceScaleFactor: 2, hasTouch: false },
  { tier: 'P0', size: '1920x1080', width: 1920, height: 1080, deviceScaleFactor: 1, hasTouch: false },
  { tier: 'P1', size: '2560x1440', width: 2560, height: 1440, deviceScaleFactor: 1, hasTouch: false },
  { tier: 'P1', size: '1024x768', width: 1024, height: 768, deviceScaleFactor: 2, hasTouch: true },
  { tier: 'P1', size: '390x844', width: 390, height: 844, deviceScaleFactor: 3, hasTouch: true },
  { tier: 'P1', size: '360x800', width: 360, height: 800, deviceScaleFactor: 3, hasTouch: true },
  { tier: 'P1', size: '844x390', width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true },
];

const smokeProjects = ENGINES.map((engine) => ({
  name: engine.name,
  // Chromium also runs the links, reduced-motion, keyboard and axe suite; other engines keep the original smoke scope.
  testMatch:
    engine.name === 'chromium'
      ? /(routes|pillar-interactions|links-a11y)\.spec\.js$/
      : /(routes|pillar-interactions)\.spec\.js$/,
  use: {
    ...engine.device,
    viewport: smokeViewport,
    ...(engine.name === 'chromium'
      ? {
          channel: 'chromium',
          launchOptions: { args: softwareGlArgs.filter((arg) => arg !== '--use-angle=swiftshader') },
        }
      : {}),
  },
}));

// Per-engine viewport settings shared by the matrix and pillar phone projects.
const viewportUse = (engine, viewport) => ({
  ...engine.device,
  viewport: { width: viewport.width, height: viewport.height },
  screen: { width: viewport.width, height: viewport.height },
  deviceScaleFactor: viewport.deviceScaleFactor,
  hasTouch: viewport.hasTouch,
  // Firefox does not support isMobile: true; its touch viewports emulate size, DPR and coarse pointer only.
  ...(viewport.hasTouch && engine.name !== 'firefox' ? { isMobile: true } : {}),
  // Playwright's default headless Chromium shell cannot reach the host GPU, and forcing SwiftShader made heavy 3D cells time out.
  // New headless Chromium uses hardware WebGL when available and falls back to SwiftShader through --enable-unsafe-swiftshader.
  ...(engine.name === 'chromium'
    ? {
        channel: 'chromium',
        launchOptions: { args: softwareGlArgs.filter((arg) => arg !== '--use-angle=swiftshader') },
      }
    : {}),
});

const matrixProjects = ENGINES.flatMap((engine) =>
  VIEWPORTS.map((viewport) => ({
    name: `${engine.name}-${viewport.tier}-${viewport.size}`,
    testMatch: /viewport-matrix\.spec\.js$/,
    metadata: { engine: engine.name, tier: viewport.tier, viewport: viewport.size },
    use: viewportUse(engine, viewport),
  }))
);

// Phone viewport for the pillar interaction suite (narrow HUD and touch drag); desktop runs reuse the smoke projects.
const PILLAR_PHONE_VIEWPORT = VIEWPORTS.find((viewport) => viewport.size === '390x844');
const pillarPhoneProjects = ENGINES.map((engine) => ({
  name: `${engine.name}-pillar-phone`,
  testMatch: /pillar-interactions\.spec\.js$/,
  metadata: { engine: engine.name, tier: PILLAR_PHONE_VIEWPORT.tier, viewport: PILLAR_PHONE_VIEWPORT.size },
  use: viewportUse(engine, PILLAR_PHONE_VIEWPORT),
}));

// Branded GPU smoke and low-end metrics are local-only opt-ins: default and CI runs never create these projects.
const BRANDED_CHANNELS = ['msedge', 'chrome'];
const BRANDED_VIEWPORTS = [
  { size: '1366x768', width: 1366, height: 768 },
  { size: '1920x1080', width: 1920, height: 1080 },
];

const brandedProjects =
  !process.env.CI && process.env.E2E_BRANDED === '1'
    ? BRANDED_CHANNELS.flatMap((channel) =>
        BRANDED_VIEWPORTS.map(({ size, width, height }) => ({
          name: `${channel}-${size}`,
          testMatch: /branded-gpu\.spec\.js$/,
          metadata: { engine: channel, tier: 'branded', viewport: size },
          use: {
            channel,
            headless: false,
            viewport: { width, height },
            screen: { width, height },
          },
        }))
      )
    : [];

const lowEndProjects =
  !process.env.CI && process.env.E2E_LOW_END === '1'
    ? [
        {
          name: 'low-end',
          testMatch: /low-end\.spec\.js$/,
          metadata: { engine: 'chromium', tier: 'low-end', viewport: '1366x768' },
          use: {
            ...devices['Desktop Chrome'],
            viewport: smokeViewport,
            channel: 'chromium',
            launchOptions: { args: softwareGlArgs.filter((arg) => arg !== '--use-angle=swiftshader') },
            trace: 'off',
          },
        },
      ]
    : [];

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  timeout: 300_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 4,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    viewport: smokeViewport,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'npm run build && npm run preview -- --strictPort',
        url: 'http://localhost:4173',
        reuseExistingServer: false,
        timeout: 180_000,
      },
  projects: [...smokeProjects, ...pillarPhoneProjects, ...matrixProjects, ...brandedProjects, ...lowEndProjects],
});
