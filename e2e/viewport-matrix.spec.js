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

const routeSlug = (path) =>
  path === '/' ? 'home' : path.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '').toLowerCase();

async function waitForReady(page, path, id) {
  await page.goto(path);
  await page.waitForFunction(
    (routeId) => !document.body.classList.contains('is-loading') && document.body.dataset.route === routeId,
    id,
    { timeout: 290_000 },
  );
  await expect(page.locator('#app')).not.toBeEmpty();
  await expect(page.locator('#app [role="alert"]')).toHaveCount(0);
}

async function waitForSettledHeading(page) {
  await page.waitForFunction(
    () => {
      const app = document.getElementById('app');
      const heading = app?.querySelector('h1');
      if (!heading) return true;
      for (let el = heading; el && el !== app; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.display === 'none') break;
        if (
          style.visibility === 'hidden' ||
          Number(style.opacity) < 0.99 ||
          (style.transform && style.transform !== 'none')
        ) {
          return false;
        }
      }
      return true;
    },
    undefined,
    { timeout: 15_000 },
  );
}

async function readLayout(page) {
  return page.evaluate(() => {
    const toRect = (rect) => ({
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
    const isVisible = (el) => {
      if (!el) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const overlap = (a, b) => {
      if (!a || !b) return null;
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return width > 0.5 && height > 0.5 ? { width, height } : null;
    };

    const nav = document.querySelector('header.nav');
    const heading = document.querySelector('#app h1');
    const hudPanel = document.querySelector('#app .hud-shell .panel.case');
    const navRect = nav ? toRect(nav.getBoundingClientRect()) : null;
    const headingRect = isVisible(heading) ? toRect(heading.getBoundingClientRect()) : null;
    const hudRect = isVisible(hudPanel) ? toRect(hudPanel.getBoundingClientRect()) : null;

    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      navRect,
      headingRect,
      hudRect,
      headingOverlap: overlap(navRect, headingRect),
      hudOverlap: overlap(navRect, hudRect),
    };
  });
}

async function assertLayout(page, path, theme, projectName) {
  const layout = await readLayout(page);
  const label = `${projectName} · ${path} · ${theme}`;
  expect.soft(layout.navRect, `${label}: fixed header.nav is missing`).not.toBeNull();
  expect
    .soft(
      layout.scrollWidth,
      `${label}: document scroll width ${layout.scrollWidth} exceeds client width ${layout.clientWidth}`,
    )
    .toBeLessThanOrEqual(layout.clientWidth);
  expect
    .soft(
      layout.headingOverlap,
      `${label}: fixed navigation overlaps the first page heading (nav ${JSON.stringify(layout.navRect)}, heading ${JSON.stringify(layout.headingRect)})`,
    )
    .toBeNull();
  expect
    .soft(
      layout.hudOverlap,
      `${label}: fixed navigation overlaps the HUD panel (nav ${JSON.stringify(layout.navRect)}, panel ${JSON.stringify(layout.hudRect)})`,
    )
    .toBeNull();
}

async function attachScreenshot(page, testInfo, path, theme) {
  // CSS-pixel screenshots keep the gallery compact across DPR 2-3 while capturing the full viewport.
  const body = await page.screenshot({ scale: 'css' });
  await testInfo.attach(`${testInfo.project.name}--${routeSlug(path)}--${theme}.png`, {
    body,
    contentType: 'image/png',
  });
}

async function switchToDark(page) {
  const themeToggle = page.locator('#theme-toggle');
  let openedMenu = false;
  if (!(await themeToggle.isVisible())) {
    await page.locator('#nav-toggle').click();
    await expect(page.locator('header.nav')).toHaveClass(/is-open/);
    openedMenu = true;
  }
  await themeToggle.click();
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === 'dark' &&
      localStorage.getItem('stellalab-theme') === 'dark' &&
      !document.documentElement.classList.contains('is-theme-switching'),
  );
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(themeToggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('stellalab-theme'))).toBe('dark');
  if (openedMenu) {
    await page.locator('#nav-toggle').click();
    await expect(page.locator('header.nav')).not.toHaveClass(/is-open/);
    await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'false');
  }
  // Let the 3D scene draw a frame in the new theme before capturing it.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

for (const { path, id } of ROUTES) {
  test(`${path} reaches READY in Light and Dark without overflow or navigation overlap`, async ({ page }, testInfo) => {
    await waitForReady(page, path, id);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-pressed', 'false');
    await waitForSettledHeading(page);
    await assertLayout(page, path, 'light', testInfo.project.name);
    await attachScreenshot(page, testInfo, path, 'light');

    await switchToDark(page);
    await waitForSettledHeading(page);
    await assertLayout(page, path, 'dark', testInfo.project.name);
    await attachScreenshot(page, testInfo, path, 'dark');
  });
}
