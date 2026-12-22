import { test, expect } from '@playwright/test';
import { ROUTE_MANIFEST } from '../src/core/routeManifest.js';
import { CGI_PROJECTS } from '../src/data/cgiProjects.js';

// One unknown URL exercises the 404 view in addition to the canonical routes.
const UNKNOWN_ROUTE = '/__unknown-route__';

// Derived from the canonical Route Manifest and CGI project data so the list cannot drift.
const ROUTES = [
  ...ROUTE_MANIFEST.map(({ path, id }) => ({ path, id })),
  ...CGI_PROJECTS.map(({ slug }) => ({ path: `/cgi/${slug}`, id: 'cgi-detail' })),
  { path: UNKNOWN_ROUTE, id: 'not-found' },
];

// Known harmless test-environment noise. Each pattern must explain why it is safe to ignore.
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

const READY_TIMEOUT_MS = 290_000;
const SPECTRUM_READY_TIMEOUT_MS = 540_000; // Linux WebKit software-GL CI took ~4.9m on main (run 50871773098) and >290s twice on PR #126 (run 50895475192); needs headroom without changing assertions.
const SPECTRUM_TEST_TIMEOUT_MS = 600_000;

for (const { path, id } of ROUTES) {
  test(`${path} reaches READY without errors`, async ({ page, baseURL }) => {
    if (path === '/spectrum') test.setTimeout(SPECTRUM_TEST_TIMEOUT_MS);

    const origin = new URL(baseURL).origin;
    const errors = [];
    const record = (message) => {
      if (!isAllowed(message)) errors.push(message);
    };

    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      record(`console.error: ${message.text()}${message.location().url ? ` (${message.location().url})` : ''}`);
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

    await page.goto(path);
    await page.waitForFunction(() => !document.body.classList.contains('is-loading'), undefined, {
      timeout: path === '/spectrum' ? SPECTRUM_READY_TIMEOUT_MS : READY_TIMEOUT_MS,
    });
    await expect(page.locator('#app')).not.toBeEmpty();
    await expect(page.locator('body')).toHaveAttribute('data-route', id);
    await expect(page.locator('#app [role="alert"]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });
}
