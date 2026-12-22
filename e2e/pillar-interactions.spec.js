import { test, expect } from '@playwright/test';
import { ROUTE_MANIFEST } from '../src/core/routeManifest.js';

// The three HUD Pillars are the routes that own a WebGL view on the shared #gl canvas and a case-study HUD.
const PILLARS = ROUTE_MANIFEST.filter((route) => route.isHud).map(({ path, id, navLabel }) => ({ path, id, navLabel }));

// Cycle order from the acceptance criteria: Home -> each Pillar -> CGI -> About.
const CYCLE = [
  ROUTE_MANIFEST.find((route) => route.id === 'home'),
  ...PILLARS,
  ROUTE_MANIFEST.find((route) => route.id === 'cgi'),
  ROUTE_MANIFEST.find((route) => route.id === 'about'),
];

const GL_CANVAS = '#gl';
const CYCLE_COUNT = 5;

// Default READY wait for routes other than /spectrum.
const READY_TIMEOUT_MS = 290_000;
// #123: ticket #101 live full-suite load made Firefox /spectrum AC2 waitForReady exceed 290s while still loading
// still_life.glb (isolation rerun passed in 12.5s). 540s matches the routes.spec.js #122 precedent; timeout only.
const SPECTRUM_READY_TIMEOUT_MS = 540_000;
// #123: ticket #101 live full-suite Chromium /spectrum AC1/AC2 hit the default 300s test timeout while software-GL
// canvas screenshots were pending (traces show ~361s/~338s of real work; reported ~7.1m/6.5m with teardown).
// 20m covers the 540s READY wait(s) plus software-GL screenshot, drag and analysis budget (live full-suite real work was ~6m); pass/fail rules unchanged.
const SPECTRUM_TEST_TIMEOUT_MS = 1_200_000;

// Known harmless test-environment noise. Mirrors e2e/routes.spec.js; each pattern must explain why it is safe to ignore.
const ALLOWED_ERRORS = [
  // Production builds request Vercel Analytics from its same-origin script path, which only the deployed host serves; the local preview returns 404.
  /\/_vercel\/insights\/script\.js/,
  // Firefox reports YouTube's rejected cross-site __Secure-YEC cookie from the embedded video iframe as a console error; third-party embed noise, not application code.
  /__Secure-YEC.*youtube\.com\/embed\//,
  // Google scripts loaded by YouTube embeds log a Components deprecation notice from google.com/js/th/*.js; third-party embed noise, not application code.
  /The Components object is deprecated.*google\.com\/js\/th\//,
  // YouTube's embedded player logs a Permissions-Policy notice for compute-pressure from its own player script; third-party embed noise, not application code.
  /Permissions policy violation: compute-pressure is not allowed in this document\. \(https:\/\/www\.youtube\.com\/s\/player\//,
];

const isAllowed = (text) => ALLOWED_ERRORS.some((pattern) => pattern.test(text));

// #124: under full-suite load headless WebKit/software GL briefly logged "WebGL: context lost." from the
// app bundle on /spatial-imaging; the trace shows THREE.WebGLRenderer logged Context Lost then Context
// Restored, and the pixel assertions passed (an isolated rerun also passed). Only WebKit /spatial-imaging
// pillar tests may ignore that exact console error, and only after THREE logs Context Restored from the
// same app bundle; page errors, HTTP failures, other console errors and other URLs still fail.
const APP_BUNDLE_PATH = /^\/assets\/index-[A-Za-z0-9_-]+\.js$/;
const CONTEXT_LOST_CONSOLE_ERROR = /^console\.error: WebGL: context lost\. \(([^)]+)\)$/;
const CONTEXT_RESTORED_LOG = 'THREE.WebGLRenderer: Context Restored.';
const isAppBundleUrl = (url, origin) => {
  try {
    const parsed = new URL(url);
    return parsed.origin === origin && APP_BUNDLE_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
};

/** Collects console errors, uncaught page errors and same-origin HTTP failures for the whole test. */
function trackErrors(page, baseURL, { allowTransientContextLoss = false } = {}) {
  const origin = new URL(baseURL).origin;
  const errors = [];
  const pendingContextLosses = [];
  const record = (message) => {
    if (!isAllowed(message)) errors.push(message);
  };
  page.on('console', (message) => {
    if (
      allowTransientContextLoss &&
      message.type() === 'log' &&
      message.text() === CONTEXT_RESTORED_LOG &&
      isAppBundleUrl(message.location().url, origin)
    ) {
      // Context recovered before the assertions: drop the tolerated loss console error if it was recorded.
      for (const pending of pendingContextLosses) {
        const index = errors.indexOf(pending);
        if (index !== -1) errors.splice(index, 1);
      }
      pendingContextLosses.length = 0;
      return;
    }
    if (message.type() !== 'error') return;
    const text = `console.error: ${message.text()}${message.location().url ? ` (${message.location().url})` : ''}`;
    if (allowTransientContextLoss) {
      const match = CONTEXT_LOST_CONSOLE_ERROR.exec(text);
      if (match && isAppBundleUrl(match[1], origin)) pendingContextLosses.push(text);
    }
    record(text);
  });
  page.on('pageerror', (error) => record(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() < 400) return;
    let url;
    try {
      url = new URL(response.url());
    } catch {
      return;
    }
    if (url.origin !== origin) return;
    record(`same-origin HTTP ${response.status()}: ${response.url()}`);
  });
  return errors;
}

/** READY = the route module has mounted (data-route set), the boot/navigation loader is gone and the route content is in place. */
async function waitForReady(page, id) {
  const timeout = id === 'spectrum' ? SPECTRUM_READY_TIMEOUT_MS : READY_TIMEOUT_MS;
  await page.waitForFunction(
    (routeId) => {
      const app = document.getElementById('app');
      const loader = document.getElementById('loader');
      return (
        document.body.dataset.route === routeId &&
        !document.body.classList.contains('is-loading') &&
        !document.documentElement.classList.contains('is-404-boot') &&
        Boolean(app && app.childElementCount > 0) &&
        (!loader || loader.classList.contains('is-hidden') || getComputedStyle(loader).visibility === 'hidden')
      );
    },
    id,
    { timeout },
  );
  // The router fades #gl in and reveals content with GSAP inline opacity after the loader hides
  // (clearProps on completion). Wait for those tweens to finish so canvas captures never sample a
  // mid-fade frame and the router's serialized swap queue is idle before the next navigation;
  // under parallel-suite load GSAP lag smoothing can stretch them across many slow frames.
  await page.waitForFunction(
    () => {
      const gl = document.getElementById('gl');
      return (
        (!gl || (!gl.style.opacity && !gl.style.visibility)) &&
        !document.querySelector('#app [style*="opacity"], .hud-shell [style*="opacity"]')
      );
    },
    undefined,
    { timeout },
  );
  await expect(page.locator('#app [role="alert"]')).toHaveCount(0);
}

/** Opens the mobile navigation sheet when it is the only way to reach a control (narrow viewports). */
async function ensureNavOpen(page) {
  const toggle = page.locator('#nav-toggle');
  if (!(await toggle.isVisible())) return;
  const header = page.locator('header.nav');
  if (await header.evaluate((el) => el.classList.contains('is-open'))) return;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

async function navigateViaNav(page, path, id) {
  await ensureNavOpen(page);
  await page.locator(`header.nav a[href="${path}"]`).click();
  await page.waitForFunction((routeId) => document.body.dataset.route === routeId, id, { timeout: READY_TIMEOUT_MS });
  await waitForReady(page, id);
}

/** Finds a point on the WebGL canvas that is not covered by any DOM overlay, so pointer input reaches the canvas. */
async function findCanvasPoint(page) {
  const point = await page.evaluate(() => {
    const canvas = document.getElementById('gl');
    for (const fy of [0.5, 0.35, 0.65, 0.25, 0.75]) {
      for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const x = Math.round(innerWidth * fx);
        const y = Math.round(innerHeight * fy);
        if (document.elementFromPoint(x, y) === canvas) return { x, y };
      }
    }
    return null;
  });
  expect(point, 'no uncovered point on #gl for pointer input').not.toBeNull();
  return point;
}

// Captures only the WebGL canvas: DOM overlays are hidden with visibility (layout unchanged), so HUD pixels never count as scene pixels.
// Keep the style injected for the page: toggling it around each screenshot can race WebKit/Firefox compositing under load and
// capture overlays in one frame, which reads as idle drift. The rAF wait lets the hidden style paint before the first capture.
const canvasOverlayHiddenPages = new WeakSet();
async function captureCanvas(page) {
  if (!canvasOverlayHiddenPages.has(page)) {
    await page.addStyleTag({ content: '#app, header.nav, #loader { visibility: hidden !important; }' });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    canvasOverlayHiddenPages.add(page);
  }
  return page.locator(GL_CANVAS).screenshot();
}

// A pixel is "background" when every RGB channel is within this many levels of the dominant color.
const BACKGROUND_TOLERANCE = 8;
// AC1: at least this share of canvas pixels must differ from the dominant (background) color.
const AC1_MIN_NON_BACKGROUND = 0.02;
// AC2: a pixel counts as changed when any RGB channel moves by more than this many levels (absorbs dithering noise).
const DIFF_TOLERANCE = 8;
// AC2: the drag must change at least this share of pixels...
const AC2_MIN_DRAG_CHANGE = 0.01;
// ...and change clearly more than the idle drift measured between two frames without any input.
const AC2_MIN_DRAG_TO_IDLE_RATIO = 5;

/**
 * Decodes PNG frames in the page and measures them.
 * frame: dominant (background) color and share of non-background pixels (AC1).
 * pair: share of pixels changed between frame A and B (AC2), where a changed pixel moves by more than DIFF_TOLERANCE on any channel.
 */
async function analyzeFrames(page, pngA, pngB = null) {
  return page.evaluate(
    async ({ a, b, bgTolerance, diffTolerance }) => {
      const decode = (base64) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onerror = () => reject(new Error('screenshot could not be decoded'));
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth;
            c.height = img.naturalHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0);
            resolve({ width: c.width, height: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data });
          };
          img.src = `data:image/png;base64,${base64}`;
        });
      const frame = await decode(a);
      const { data } = frame;
      const total = data.length / 4;
      // Dominant color = most frequent exact RGB, taken as the backdrop.
      const counts = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      let dominant = 0;
      let best = -1;
      for (const [key, n] of counts) if (n > best) { best = n; dominant = key; }
      const dr = (dominant >> 16) & 255;
      const dg = (dominant >> 8) & 255;
      const db = dominant & 255;
      let nonBackground = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (Math.max(Math.abs(data[i] - dr), Math.abs(data[i + 1] - dg), Math.abs(data[i + 2] - db)) > bgTolerance) nonBackground++;
      }
      const result = {
        width: frame.width,
        height: frame.height,
        dominantRgb: [dr, dg, db],
        dominantShare: best / total,
        nonBackgroundFraction: nonBackground / total,
        diffFraction: null,
      };
      if (b) {
        const other = await decode(b);
        if (other.width !== frame.width || other.height !== frame.height) throw new Error('frames differ in size');
        let changed = 0;
        const od = other.data;
        for (let i = 0; i < data.length; i += 4) {
          if (Math.max(Math.abs(data[i] - od[i]), Math.abs(data[i + 1] - od[i + 1]), Math.abs(data[i + 2] - od[i + 2])) > diffTolerance) changed++;
        }
        result.diffFraction = changed / total;
      }
      return result;
    },
    { a: pngA.toString('base64'), b: pngB ? pngB.toString('base64') : null, bgTolerance: BACKGROUND_TOLERANCE, diffTolerance: DIFF_TOLERANCE },
  );
}

/** Drags across the canvas with the mouse; used on desktop (fine pointer) projects. */
async function mouseDrag(page, start, dx, dy) {
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 14 });
  await page.mouse.up();
}

/** Drags across the canvas with real touch input; Chromium exposes this through CDP only. */
async function touchDrag(page, start, dx, dy) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 14;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps, id: 1 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

const AC2_IDLE_WINDOW_MS = 900;
const AC2_IDLE_MAX_DRIFT = AC2_MIN_DRAG_CHANGE / 2;
const AC2_IDLE_MAX_ATTEMPTS = 3;

/**
 * Captures two frames AC2_IDLE_WINDOW_MS apart and returns them as the idle baseline.
 * Retries while the window still changes >= AC2_IDLE_MAX_DRIFT of pixels (intro camera
 * tweens or late asset pop-in), so ambient entry motion is never counted as idle drift.
 * Bounded by attempts, not wall-clock, because slow software-WebGL screenshots can take ~15s each.
 */
async function measureIdleBaseline(page) {
  let previous = await captureCanvas(page);
  let diff = null;
  for (let attempt = 1; attempt <= AC2_IDLE_MAX_ATTEMPTS; attempt += 1) {
    await page.waitForTimeout(AC2_IDLE_WINDOW_MS);
    const next = await captureCanvas(page);
    diff = (await analyzeFrames(page, previous, next)).diffFraction;
    if (diff < AC2_IDLE_MAX_DRIFT) return { idleA: previous, idleB: next, idle: diff };
    previous = next;
  }
  throw new Error(`no idle baseline: ${AC2_IDLE_MAX_ATTEMPTS} x ${AC2_IDLE_WINDOW_MS}ms windows each changed >= ${AC2_IDLE_MAX_DRIFT} of pixels (last ${diff})`);
}

const isNarrow = (page) => page.viewportSize().width <= 900;
const isTouch = (testInfo) => Boolean(testInfo.project.use.hasTouch);
const isChromium = (testInfo) => testInfo.project.name.startsWith('chromium');
const isWebKit = (testInfo) => testInfo.project.name.startsWith('webkit');

for (const pillar of PILLARS) {
  test.describe(`${pillar.navLabel} pillar`, () => {
    // #123: /spectrum pillar tests AC1–AC4 wait on the heavy still-life READY and software-GL canvas captures under
    // full-suite load; widen their per-test budget only. Assertions and thresholds are unchanged.
    if (pillar.id === 'spectrum') test.beforeEach(() => test.setTimeout(SPECTRUM_TEST_TIMEOUT_MS));
    const errorTrackingOptions = (testInfo) => ({
      allowTransientContextLoss: isWebKit(testInfo) && pillar.id === 'spatial-imaging',
    });

    test('AC1: the WebGL canvas is not a single uniform color', async ({ page, baseURL }, testInfo) => {
      const errors = trackErrors(page, baseURL, errorTrackingOptions(testInfo));
      await page.goto(pillar.path);
      await waitForReady(page, pillar.id);
      if (pillar.id === 'spectrum') {
        // The Spectrum route falls back to a 2D patch view without WebGL; the 3D still life must be the one on screen.
        await expect(page.locator('.sp-stage')).toHaveAttribute('data-view', '3d');
      }
      await expect(page.locator(GL_CANVAS)).toBeVisible();
      const stats = await analyzeFrames(page, await captureCanvas(page));
      testInfo.annotations.push({ type: 'ac1', description: JSON.stringify(stats) });
      expect(
        stats.nonBackgroundFraction,
        `${pillar.id}: non-background share ${stats.nonBackgroundFraction.toFixed(4)} < ${AC1_MIN_NON_BACKGROUND}`,
      ).toBeGreaterThanOrEqual(AC1_MIN_NON_BACKGROUND);
      expect(errors).toEqual([]);
    });

    test('AC2: drag on the canvas changes the rendered frame', async ({ page, baseURL }, testInfo) => {
      test.skip(
        isTouch(testInfo) && !isChromium(testInfo),
        'Touch drag needs CDP Input.dispatchTouchEvent, which only Chromium exposes; Playwright has no touch-drag API for Firefox or WebKit.',
      );
      const errors = trackErrors(page, baseURL, errorTrackingOptions(testInfo));
      await page.goto(pillar.path);
      await waitForReady(page, pillar.id);
      const start = await findCanvasPoint(page);
      // Frame A, idle wait, frame B: the drift the scene makes with no input at all.
      const { idleA, idleB, idle: idle } = await measureIdleBaseline(page);
      if (isTouch(testInfo)) await touchDrag(page, start, -160, -70);
      else await mouseDrag(page, start, -160, -70);
      // Let OrbitControls damping and any tween settle before frame C is captured.
      await page.waitForTimeout(900);
      const dragC = await captureCanvas(page);
      const drag = (await analyzeFrames(page, idleB, dragC)).diffFraction;
      const input = isTouch(testInfo) ? 'touch' : 'pointer';
      testInfo.annotations.push({ type: 'ac2', description: JSON.stringify({ input, idle, drag }) });
      expect(drag, `${pillar.id}: ${input} drag changed ${drag.toFixed(4)} of pixels, below ${AC2_MIN_DRAG_CHANGE}`).toBeGreaterThanOrEqual(AC2_MIN_DRAG_CHANGE);
      expect(
        drag,
        `${pillar.id}: ${input} drag change ${drag.toFixed(4)} is not >= ${AC2_MIN_DRAG_TO_IDLE_RATIO}x idle drift ${idle.toFixed(4)}`,
      ).toBeGreaterThanOrEqual(AC2_MIN_DRAG_TO_IDLE_RATIO * idle);
      expect(errors).toEqual([]);
    });

    test('AC3: the HUD toggle flips aria-expanded and collapses the panel on narrow viewports', async ({ page, baseURL }, testInfo) => {
      test.skip(!isNarrow(page), 'Narrow-viewport HUD collapse is only meaningful below the 900px compact breakpoint.');
      const errors = trackErrors(page, baseURL, errorTrackingOptions(testInfo));
      await page.goto(pillar.path);
      await waitForReady(page, pillar.id);
      const toggle = page.locator('#app .hud-toggle');
      const panel = page.locator('#app .hud-shell .panel.case');
      // A collapsed panel is `display: none`, so its box is null; an expanded panel has a real height.
      const panelHeight = async () => (await panel.boundingBox())?.height ?? 0;
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(panelHeight, { timeout: 5_000 }).toBe(0);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect.poll(panelHeight, { timeout: 5_000 }).toBeGreaterThan(120);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(panelHeight, { timeout: 5_000 }).toBe(0);
      expect(errors).toEqual([]);
    });

    test('AC4: toggling theme inside the Pillar produces no console or page errors', async ({ page, baseURL }, testInfo) => {
      const errors = trackErrors(page, baseURL, errorTrackingOptions(testInfo));
      await page.goto(pillar.path);
      await waitForReady(page, pillar.id);
      await ensureNavOpen(page);
      const themeToggle = page.locator('#theme-toggle');
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.waitForFunction(() => !document.documentElement.classList.contains('is-theme-switching'));
      await page.waitForTimeout(400); // let the 3D scene draw a frame in the new theme
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await page.waitForFunction(() => !document.documentElement.classList.contains('is-theme-switching'));
      await page.waitForTimeout(400);
      expect(errors).toEqual([]);
    });
  });
}

test(`AC5: cycling ${CYCLE.map((r) => r.navLabel).join(' -> ')} ${CYCLE_COUNT} times stays error-free and reaches READY`, async ({ page, baseURL }) => {
  // Full-suite load can exceed 15 min on chromium; route-attribute waits stay at 290 s while waitForReady uses 290 s (540 s for /spectrum).
  test.setTimeout(1_800_000);
  const errors = trackErrors(page, baseURL);
  const home = CYCLE[0];
  const visits = [];

  await page.goto(home.path);
  await waitForReady(page, home.id);

  // Every step is a client-side navigation through the real nav links (Home via the brand link).
  for (let cycle = 0; cycle < CYCLE_COUNT; cycle++) {
    for (const route of CYCLE.slice(1)) {
      await navigateViaNav(page, route.path, route.id);
      visits.push(route.id);
    }
    if (cycle < CYCLE_COUNT - 1) {
      await ensureNavOpen(page);
      await page.locator('header.nav a.brand').click();
      await page.waitForFunction((id) => document.body.dataset.route === id, home.id, { timeout: READY_TIMEOUT_MS });
      await waitForReady(page, home.id);
      visits.push(home.id);
    }
  }

  expect(visits.filter((id) => id !== home.id)).toHaveLength(CYCLE_COUNT * (CYCLE.length - 1));
  expect(errors).toEqual([]);
});
