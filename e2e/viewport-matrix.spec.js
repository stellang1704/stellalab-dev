import { test, expect } from '@playwright/test';
import { ROUTE_MANIFEST } from '../src/core/routeManifest.js';
import { CGI_PROJECTS } from '../src/data/cgiProjects.js';

// One unknown URL exercises the 404 view in addition to the canonical routes.
const UNKNOWN_ROUTE = '/__unknown-route__';

// Derived from the canonical Route Manifest and CGI project data so the list cannot drift.
const ROUTES = [
  ...ROUTE_MANIFEST.map(({ path, id, isHud }) => ({ path, id, isHud })),
  ...CGI_PROJECTS.map(({ slug }) => ({ path: `/cgi/${slug}`, id: 'cgi-detail', isHud: false })),
  { path: UNKNOWN_ROUTE, id: 'not-found', isHud: false },
];

const routeSlug = (path) =>
  path === '/' ? 'home' : path.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '').toLowerCase();

async function waitForReady(page, path, id) {
  await page.goto(path);
  await page.waitForFunction(
    (routeId) =>
      !document.body.classList.contains('is-loading') &&
      document.body.dataset.route === routeId &&
      !document.documentElement.classList.contains('is-404-boot'),
    id,
    { timeout: 290_000 },
  );
  await expect(page.locator('#app')).not.toBeEmpty();
  await expect(page.locator('#app [role="alert"]')).toHaveCount(0);
}

async function waitForSettledContent(page) {
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const app = document.getElementById('app');
        if (!app) {
          resolve();
          return;
        }
        const started = performance.now();
        let previous = null;
        const frame = () => {
          const appStyle = getComputedStyle(app);
          const appVisible =
            appStyle.display !== 'none' && appStyle.visibility !== 'hidden' && Number(appStyle.opacity) >= 0.99;
          const imagesReady = [...app.querySelectorAll('img')].every((img) => {
            const style = getComputedStyle(img);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return true;
            const rect = img.getBoundingClientRect();
            const inViewport = rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
            return !inViewport || img.complete;
          });
          const signature = [...app.querySelectorAll('*')]
            .map((el) => {
              const style = getComputedStyle(el);
              return `${style.display}|${style.visibility}|${style.opacity}|${style.transform}`;
            })
            .join('\n');
          if (!appVisible || !imagesReady) {
            previous = null;
          } else if (previous === signature) {
            resolve();
            return;
          } else {
            previous = signature;
          }
          if (performance.now() - started > 15_000) {
            reject(new Error('Content did not settle within 15s'));
            return;
          }
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
  );
}

async function ensureHudExpanded(page) {
  const toggle = page.locator('#app .hud-toggle');
  if ((await toggle.count()) === 0) return false;
  if ((await toggle.getAttribute('aria-expanded')) === 'true') return false;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await waitForSettledContent(page);
  return true;
}

async function collapseHud(page) {
  const toggle = page.locator('#app .hud-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await waitForSettledContent(page);
  // The camera view-offset tween runs for 240ms in Three.js and is not visible in the DOM styles.
  await page.waitForTimeout(300);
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
    const hudShell = document.querySelector('#app .hud-shell');
    const hudToggle = document.querySelector('#app .hud-toggle');
    const hudPanel = document.querySelector('#app .hud-shell .panel.case');
    const navRect = nav ? toRect(nav.getBoundingClientRect()) : null;
    const headingRect = isVisible(heading) ? toRect(heading.getBoundingClientRect()) : null;
    const hudRect = isVisible(hudPanel) ? toRect(hudPanel.getBoundingClientRect()) : null;
    const hudOverflows = [];
    if (hudShell && hudRect) {
      for (const el of hudShell.querySelectorAll('button, .panel.case, .controls, table.metrics')) {
        if (!isVisible(el)) continue;
        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
          const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
          hudOverflows.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || null,
            text,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          });
        }
      }
    }

    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      navRect,
      headingRect,
      hudRect,
      hasHeading: Boolean(heading),
      hasHudPanel: Boolean(hudPanel),
      hudCollapsed: hudShell ? hudToggle?.getAttribute('aria-expanded') !== 'true' : null,
      headingOverlap: overlap(navRect, headingRect),
      hudOverlap: overlap(navRect, hudRect),
      hudOverflows,
    };
  });
}

function expectNoHorizontalOverflow(layout, label) {
  expect
    .soft(
      layout.scrollWidth,
      `${label}: document scroll width ${layout.scrollWidth} exceeds client width ${layout.clientWidth}`,
    )
    .toBeLessThanOrEqual(layout.clientWidth);
}

async function assertNoHorizontalOverflow(page, path, theme, projectName) {
  const layout = await readLayout(page);
  expectNoHorizontalOverflow(layout, `${projectName} · ${path} · ${theme}`);
}

async function assertLayout(page, path, theme, projectName, expectHud) {
  const layout = await readLayout(page);
  const label = `${projectName} · ${path} · ${theme}`;
  expect.soft(layout.navRect, `${label}: fixed header.nav is missing`).not.toBeNull();
  expect.soft(layout.hasHeading, `${label}: first page heading is missing`).toBe(true);
  expect.soft(layout.headingRect, `${label}: first page heading is not visible`).not.toBeNull();
  if (expectHud) {
    expect.soft(layout.hasHudPanel, `${label}: HUD panel is missing`).toBe(true);
    expect
      .soft(layout.hudCollapsed, `${label}: HUD is still collapsed while measuring navigation overlap`)
      .toBe(false);
    expect.soft(layout.hudRect, `${label}: HUD panel is not visible`).not.toBeNull();
    expect
      .soft(
        layout.hudOverflows,
        `${label}: HUD controls or telemetry overflow horizontally (${JSON.stringify(layout.hudOverflows)})`,
      )
      .toEqual([]);
  }
  expectNoHorizontalOverflow(layout, label);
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
    await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'true');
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
    await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'false');
  }
  // Let the 3D scene draw a frame in the new theme before capturing it.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

for (const { path, id, isHud } of ROUTES) {
  test(`${path} reaches READY in Light and Dark without overflow or navigation overlap`, async ({ page }, testInfo) => {
    await waitForReady(page, path, id);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#theme-toggle')).toHaveAttribute('aria-pressed', 'false');
    await waitForSettledContent(page);
    const expandedForLight = await ensureHudExpanded(page);
    await assertLayout(page, path, 'light', testInfo.project.name, isHud);
    if (expandedForLight) {
      await collapseHud(page);
      await assertNoHorizontalOverflow(page, path, 'light', testInfo.project.name);
    }
    await attachScreenshot(page, testInfo, path, 'light');

    await switchToDark(page);
    await waitForSettledContent(page);
    const expandedForDark = await ensureHudExpanded(page);
    await assertLayout(page, path, 'dark', testInfo.project.name, isHud);
    if (expandedForDark) {
      await collapseHud(page);
      await assertNoHorizontalOverflow(page, path, 'dark', testInfo.project.name);
    }
    await attachScreenshot(page, testInfo, path, 'dark');
  });
}

test('home pillar cards keep their 1920x1080 copy rhythm', async ({ page }) => {
  const viewport = page.viewportSize();
  test.skip(viewport?.width !== 1920 || viewport?.height !== 1080, 'Copy fit contract is pinned to 1920x1080');
  await waitForReady(page, '/', 'home');
  await waitForSettledContent(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll('.pillars .card')];
    return (
      cards.length === 4 &&
      cards.every((card) => {
        const style = getComputedStyle(card);
        return style.visibility === 'visible' && Number(style.opacity) >= 0.99 && style.transform === 'none';
      })
    );
  });

  const layout = await page.evaluate(() => {
    const round = (value) => Math.round(value * 100) / 100;
    const cards = [...document.querySelectorAll('.pillars .card')];
    const analyzeText = (el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0.5 && rect.height > 0.5);
      const lines = [];
      for (const rect of rects) {
        const line = lines.find((candidate) => Math.abs(candidate.top - rect.top) <= 1.5);
        if (line) {
          line.top = Math.min(line.top, rect.top);
          line.bottom = Math.max(line.bottom, rect.bottom);
          line.left = Math.min(line.left, rect.left);
          line.right = Math.max(line.right, rect.right);
        } else {
          lines.push({ top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right });
        }
      }
      lines.sort((a, b) => a.top - b.top);
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const contentTop = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
      const contentBottom = box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom);
      const contentLeft = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
      const contentRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
      const lastLine = lines[lines.length - 1];
      // Range glyph boxes can overshoot the tight heading line box by ~2 px (measured 1.1–2 px).
      const clipTolerance = 3;
      return {
        lines: lines.length,
        lastLineFill: lastLine ? (lastLine.right - lastLine.left) / (contentRight - contentLeft) : 0,
        contained: lines.every(
          (line) =>
            line.top >= contentTop - clipTolerance &&
            line.bottom <= contentBottom + clipTolerance &&
            line.left >= contentLeft - clipTolerance &&
            line.right <= contentRight + clipTolerance,
        ),
        // Firefox headings can report 1 px scroll overflow from rounding; a clipped line would be ~21 px.
        scrollFits: el.scrollHeight <= el.clientHeight + 2,
      };
    };
    return {
      viewport: {
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
      cards: cards.map((card) => {
        const title = card.querySelector('h3');
        const body = card.querySelector('p');
        const bar = card.querySelector('.bar');
        const cardRect = card.getBoundingClientRect();
        const titleRect = title.getBoundingClientRect();
        const bodyRect = body.getBoundingClientRect();
        const titleText = analyzeText(title);
        const bodyText = analyzeText(body);
        return {
          titleLines: titleText.lines,
          bodyLines: bodyText.lines,
          titleHeight: round(titleRect.height),
          titleTop: round(titleRect.top),
          bodyTop: round(bodyRect.top),
          bodyBottom: round(bodyRect.bottom),
          barTop: round(bar.getBoundingClientRect().top),
          barBottom: round(bar.getBoundingClientRect().bottom),
          titleContained: titleText.contained,
          titleScrollFits: titleText.scrollFits,
          bodyContained: bodyText.contained,
          bodyScrollFits: bodyText.scrollFits,
          cardTop: round(cardRect.top),
          cardBottom: round(cardRect.bottom),
          cardLeft: round(cardRect.left),
          cardRight: round(cardRect.right),
          lastLineFill: round(bodyText.lastLineFill),
        };
      }),
    };
  });
  const metrics = layout.cards;

  const spread = (values) => Math.max(...values) - Math.min(...values);
  expect(metrics).toHaveLength(4);
  expect(metrics.map((card) => card.titleLines)).toEqual([1, 2, 1, 1]);
  expect(metrics.map((card) => card.bodyLines)).toEqual([4, 3, 4, 4]);
  expect(spread(metrics.map((card) => card.titleTop))).toBeLessThanOrEqual(1);
  expect(spread([metrics[0].bodyTop, metrics[2].bodyTop, metrics[3].bodyTop])).toBeLessThanOrEqual(1);
  const oneTitleLine = metrics[0].titleHeight / metrics[0].titleLines;
  expect(Math.abs(metrics[1].bodyTop - metrics[0].bodyTop - oneTitleLine)).toBeLessThanOrEqual(1);
  // A 2-line title + 3-line body leaves card 2's body bottom ~1.9 px lower than the others; bars stay pixel-aligned.
  expect(spread(metrics.map((card) => card.bodyBottom))).toBeLessThanOrEqual(2.5);
  expect(spread(metrics.map((card) => card.barTop))).toBeLessThanOrEqual(1);
  expect(spread(metrics.map((card) => card.barBottom))).toBeLessThanOrEqual(1);
  // Lowest accepted baseline last-line fill is 0.721 (Spatial); 0.70 rejects orphan lines across engines.
  expect(layout.viewport.scrollWidth).toBeLessThanOrEqual(layout.viewport.clientWidth);
  metrics.forEach((card, index) => {
    const label = `card ${index + 1}`;
    expect(card.titleContained, `${label} title line boxes inside content box`).toBe(true);
    expect(card.bodyContained, `${label} body line boxes inside content box`).toBe(true);
    expect(card.titleScrollFits, `${label} title scrollHeight fits clientHeight`).toBe(true);
    expect(card.bodyScrollFits, `${label} body scrollHeight fits clientHeight`).toBe(true);
    expect(card.cardTop, `${label} card top within viewport`).toBeGreaterThanOrEqual(0);
    expect(card.cardBottom, `${label} card bottom within viewport`).toBeLessThanOrEqual(layout.viewport.height);
    expect(card.cardLeft, `${label} card left within viewport`).toBeGreaterThanOrEqual(0);
    expect(card.cardRight, `${label} card right within viewport`).toBeLessThanOrEqual(layout.viewport.width);
    expect(card.lastLineFill, `${label} last-line fill`).toBeGreaterThanOrEqual(0.7);
  });
});
