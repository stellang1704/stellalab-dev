import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ROUTE_MANIFEST } from '../src/core/routeManifest.js';
import { CGI_PROJECTS } from '../src/data/cgiProjects.js';

// One unknown URL exercises the 404 view in addition to the canonical routes.
const UNKNOWN_ROUTE = '/__unknown-route__';
const CV_PATH = '/Stella-Nguyen-CV.pdf';
const READY_TIMEOUT_MS = 290_000;
const EXTERNAL_TIMEOUT_MS = 5_000;
// Upper bound on Tab presses while searching for one control; the Spectrum HUD sits late in the tab order.
const TAB_LIMIT = 60;

// Mirrors routes.spec.js so every route in the link, motion and axe checks stays in sync with the manifest.
const ROUTES = [
  ...ROUTE_MANIFEST.map(({ path, id }) => ({ path, id })),
  ...CGI_PROJECTS.map(({ slug }) => ({ path: `/cgi/${slug}`, id: 'cgi-detail' })),
  { path: UNKNOWN_ROUTE, id: 'not-found' },
];

const ROUTE_IDS = new Map(ROUTE_MANIFEST.map(({ path, id }) => [path, id]));
const HUD_ROUTES = ROUTE_MANIFEST.filter(({ isHud }) => isHud);

const NAV_SELECTORS = ['/spectrum', '/spatial-imaging', '/robotic-arm', '/cgi', '/about'].map(
  (path) => `#primary-nav a[href="${path}"]`,
);
const THEME_SELECTOR = '#theme-toggle';
const HUD_TOGGLE_SELECTOR = 'button.hud-toggle';

// Known harmless test-environment noise. Each pattern must explain why it is safe to ignore.
// Mirrored in routes.spec.js and pillar-interactions.spec.js; extracting a shared helper is
// deferred to a follow-up (issue #97 review round 1, B1:F2/B2:S-2).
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

// Internal targets already proven to render a valid route. Tests in this file run serially in one worker,
// so this avoids reloading heavy 3D routes that many pages link to.
const verifiedRouteTargets = new Set();

/** Resolves an href to an http(s) URL, or null for hash-only, mailto:, tel:, javascript: and malformed hrefs. */
function parseHttpUrl(href, base) {
  if (!href || href.startsWith('#')) return null;
  let url;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
}

/** Returns the data-route id a pathname must render, or null when the path is not an app route. */
function expectedRouteId(pathname) {
  if (ROUTE_IDS.has(pathname)) return ROUTE_IDS.get(pathname);
  const slug = pathname.match(/^\/cgi\/([^/]+)$/)?.[1];
  if (slug && CGI_PROJECTS.some((project) => project.slug === slug)) return 'cgi-detail';
  return null;
}

/** READY = expected route mounted, boot/navigation loader gone, app content present and no error alert. */
async function waitForReady(page, id) {
  await page.waitForFunction(
    (routeId) => {
      const app = document.getElementById('app');
      return (
        document.body.dataset.route === routeId &&
        !document.body.classList.contains('is-loading') &&
        !document.documentElement.classList.contains('is-404-boot') &&
        Boolean(app && app.childElementCount > 0)
      );
    },
    id,
    { timeout: READY_TIMEOUT_MS },
  );
  // Route entrance is a GSAP tween (inline opacity, cleared on completion). Wait for finite running
  // Web Animations and inline opacity to settle so axe never samples mid-fade colours. Endless loader
  // animations (cat SVG cycles) are ignored; they never finish by design. No fixed sleep.
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))
        .length === 0 &&
      !document.querySelector('#app [style*="opacity"], .hud-shell [style*="opacity"]'),
    undefined,
    { timeout: READY_TIMEOUT_MS },
  );
  await expect(page.locator('#app [role="alert"]')).toHaveCount(0);
}

async function anchorHrefs(page) {
  return page.$$eval('a[href]', (anchors) => anchors.map((anchor) => anchor.getAttribute('href')));
}

/** Records console errors, page errors and same-origin HTTP failures, minus the allowlist. */
function trackErrors(page, origin) {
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

  return errors;
}

// ---------------------------------------------------------------------------
// AC1: internal links resolve to real routes (or real files) and CV is served as PDF.
// ---------------------------------------------------------------------------

/**
 * Validates one internal pathname. App routes must reach READY and render the expected data-route
 * (so a 404 view fails). Other paths must be real files: vite preview and Vercel both serve index.html
 * for unknown paths with HTTP 200, so the text/html guard catches broken asset links.
 */
async function checkInternalTarget(page, request, pathname, origin) {
  const routeId = expectedRouteId(pathname);

  if (routeId) {
    if (verifiedRouteTargets.has(pathname)) return null;
    await page.goto(pathname);
    try {
      await waitForReady(page, routeId);
    } catch (error) {
      const rendered = await page.evaluate(() => document.body.dataset.route);
      if (rendered !== routeId) return `${pathname}: rendered data-route "${rendered}", expected "${routeId}"`;
      throw error;
    }
    verifiedRouteTargets.add(pathname);
    return null;
  }

  const response = await request.get(new URL(pathname, origin).href);
  if (response.status() !== 200) return `${pathname}: HTTP ${response.status()}`;
  const contentType = response.headers()['content-type'] ?? '';
  if (contentType.startsWith('text/html')) return `${pathname}: served the SPA HTML fallback (no such file)`;
  return null;
}

test.describe('internal links', () => {
  test.setTimeout(600_000);

  for (const { path, id } of ROUTES) {
    test(`${path} internal links resolve to valid routes or files`, async ({ page, request, baseURL }) => {
      const origin = new URL(baseURL).origin;
      await page.goto(path);
      await waitForReady(page, id);

      const targets = new Set();
      for (const href of await anchorHrefs(page)) {
        const url = parseHttpUrl(href, origin);
        if (url && url.origin === origin) targets.add(url.pathname);
      }

      const failures = [];
      for (const target of targets) {
        const failure = await checkInternalTarget(page, request, target, origin);
        if (failure) failures.push(failure);
      }

      expect(failures).toEqual([]);
    });
  }
});

test(`CV PDF ${CV_PATH} is served as application/pdf`, async ({ request }) => {
  const response = await request.get(CV_PATH);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/^application\/pdf\b/);
});

// ---------------------------------------------------------------------------
// AC2: external links are probed only on demand and only ever produce warnings.
// ---------------------------------------------------------------------------

/** Returns { ok, label } for an external URL. HEAD is tried first; GET is the fallback for hosts that reject HEAD. */
async function probeExternal(request, url) {
  try {
    let response = await request.head(url, { timeout: EXTERNAL_TIMEOUT_MS });
    if (response.status() === 405 || response.status() === 501) {
      response = await request.get(url, { timeout: EXTERNAL_TIMEOUT_MS });
    }
    const status = response.status();
    return { ok: status >= 200 && status < 400, label: `HTTP ${status}` };
  } catch (error) {
    return { ok: false, label: `request failed: ${error.message.split('\n')[0]}` };
  }
}

test.describe('external links', () => {
  // Off by default: external hosts are outside our control, so probing them would make CI flaky.
  test.skip(process.env.E2E_CHECK_EXTERNAL !== '1', 'Set E2E_CHECK_EXTERNAL=1 to probe external links.');
  test.setTimeout(600_000);

  test('external links respond with 2xx or 3xx (warnings only)', async ({ page, request, baseURL }) => {
    const origin = new URL(baseURL).origin;
    const linkedFrom = new Map(); // external URL -> route paths that link to it

    for (const { path, id } of ROUTES) {
      await page.goto(path);
      await waitForReady(page, id);
      for (const href of await anchorHrefs(page)) {
        const url = parseHttpUrl(href, origin);
        if (!url || url.origin === origin) continue;
        if (!linkedFrom.has(url.href)) linkedFrom.set(url.href, new Set());
        linkedFrom.get(url.href).add(path);
      }
    }

    for (const [url, pages] of linkedFrom) {
      const { ok, label } = await probeExternal(request, url);
      if (ok) continue;
      // Warnings only: a flaky third-party host must not fail the suite.
      test.info().annotations.push({
        type: 'warning',
        description: `${url} -> ${label} (linked from ${[...pages].join(', ')})`,
      });
    }
  });
});

// ---------------------------------------------------------------------------
// AC3: every route reaches READY with no console or page errors under reduced motion.
// ---------------------------------------------------------------------------

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const { path, id } of ROUTES) {
    test(`${path} reaches READY without errors under reduced motion`, async ({ page, baseURL }) => {
      const origin = new URL(baseURL).origin;
      const errors = trackErrors(page, origin);

      await page.goto(path);
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      await waitForReady(page, id);

      expect(errors).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
// AC4: keyboard reaches and activates nav links, theme toggle and HUD toggle, with a visible focus style.
// ---------------------------------------------------------------------------

/** Presses Tab until the element matching `selector` has focus. Returns false if the limit runs out. */
async function tabUntil(page, selector) {
  for (let i = 0; i <= TAB_LIMIT; i += 1) {
    if (await page.evaluate((sel) => Boolean(document.activeElement?.matches(sel)), selector)) return true;
    if (i < TAB_LIMIT) await page.keyboard.press('Tab');
  }
  return false;
}

/** Serialized into the page: the computed focus-style signals plus whether keyboard focus is active. */
function focusSignature(selector) {
  const el = document.querySelector(selector);
  if (!el) return null;
  const style = getComputedStyle(el);
  return {
    outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
    borderColor: style.borderColor,
    backgroundColor: style.backgroundColor,
    color: style.color,
    focusVisible: el.matches(':focus-visible'),
  };
}

async function expectVisibleFocus(page, selector, unfocused) {
  await expect(page.locator(selector)).toBeFocused();
  // Focus styles transition in, and CSS transitions advance with animation frames. Under parallel-suite
  // load frames can stall, so poll computed values instead of waiting for getAnimations() to settle.
  // Any in-transition value differs from the unfocused baseline only if the focus rule targets a different value.
  const structuralChange = (focused) =>
    focused.outline !== unfocused.outline ||
    focused.borderColor !== unfocused.borderColor ||
    focused.backgroundColor !== unfocused.backgroundColor ||
    focused.color !== unfocused.color;
  await expect
    .poll(
      async () => {
        const focused = await page.evaluate(focusSignature, selector);
        if (!focused?.focusVisible) return 'not :focus-visible yet';
        if (!structuralChange(focused)) {
          // A box-shadow glow alone can be imperceptible; require a structural style change.
          return `no structural change (outline "${focused.outline}", border "${focused.borderColor}", background "${focused.backgroundColor}", color "${focused.color}")`;
        }
        return 'visible';
      },
      { timeout: 20_000, message: `${selector} has no visible focus style after Tab` },
    )
    .toBe('visible');
}

const readTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** Serialized into the page: focus/hover outline state plus the resolved accent token for #theme-toggle. */
function themeToggleState() {
  const el = document.querySelector('#theme-toggle');
  if (!el) return null;
  const style = getComputedStyle(el);
  const probe = document.createElement('span');
  probe.style.color = 'var(--accent-primary)';
  document.body.append(probe);
  const accentColor = getComputedStyle(probe).color;
  probe.remove();
  return {
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    focused: document.activeElement === el,
    focusVisible: el.matches(':focus-visible'),
    hovered: el.matches(':hover'),
    switching: document.documentElement.classList.contains('is-theme-switching'),
    accentColor,
    borderColor: style.borderColor,
    boxShadow: style.boxShadow,
    outlineStyle: style.outlineStyle,
    outlineWidth: style.outlineWidth,
    outlineColor: style.outlineColor,
    outlineOffset: style.outlineOffset,
  };
}

test.describe('keyboard', () => {
  test('home: Tab reaches each nav link and the theme toggle with a visible focus style', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page, 'home');

    const targets = [...NAV_SELECTORS, THEME_SELECTOR];
    const unfocused = new Map();
    for (const selector of targets) unfocused.set(selector, await page.evaluate(focusSignature, selector));

    for (const selector of targets) {
      expect(await tabUntil(page, selector), `Tab never reached ${selector}`).toBe(true);
      await expectVisibleFocus(page, selector, unfocused.get(selector));
    }
  });

  test('home: Enter on the About nav link navigates to About', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page, 'home');

    expect(await tabUntil(page, '#primary-nav a[href="/about"]')).toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/about');
    await waitForReady(page, 'about');
  });

  test('home: Space and Enter both toggle the theme', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page, 'home');

    const initial = await page.evaluate(readTheme);
    expect(await tabUntil(page, THEME_SELECTOR)).toBe(true);

    await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(readTheme)).not.toBe(initial);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('stellalab-theme'))).toBe('dark');
    await expect(page.locator(THEME_SELECTOR)).toHaveAttribute('aria-pressed', initial === 'light' ? 'true' : 'false');

    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(readTheme)).toBe(initial);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('stellalab-theme'))).toBe('light');
  });

  test('home: theme toggle keeps its focus-visible outline while hovered', async ({ page }) => {
    test.setTimeout(90_000);
    test.skip(
      !(await page.evaluate(() => matchMedia('(hover: hover)').matches)),
      'Requires a hover-capable desktop pointer.',
    );

    await page.goto('/');
    await waitForReady(page, 'home');

    const toggle = page.locator(THEME_SELECTOR);
    const state = () => page.evaluate(themeToggleState);
    const hasFocusOutline = (current) =>
      current.focused &&
      current.focusVisible &&
      current.outlineStyle === 'solid' &&
      current.outlineWidth === '2px' &&
      current.outlineOffset === '2px' &&
      current.outlineColor === current.accentColor;
    const outlineSummary = (current) =>
      `focused=${current.focused} focusVisible=${current.focusVisible} outline=${current.outlineStyle} ${current.outlineWidth} ${current.outlineOffset} ${current.outlineColor} accent=${current.accentColor}`;

    // Fresh contexts start in Light.
    await expect.poll(async () => (await state()).theme).toBe('light');

    const unfocused = await state();
    expect(unfocused.hovered).toBe(false);
    expect(unfocused.focusVisible).toBe(false);

    // Normal pointer hover on an unfocused toggle still turns the border accent without an outline.
    await toggle.hover();
    await expect
      .poll(
        async () => {
          const current = await state();
          if (!current.hovered) return 'not :hover';
          if (current.focusVisible) return 'unexpected :focus-visible';
          if (current.borderColor !== current.accentColor) {
            return `border ${current.borderColor} != accent ${current.accentColor}`;
          }
          if (current.boxShadow !== 'none') return `box-shadow ${current.boxShadow}`;
          if (current.outlineStyle !== 'none') return `outline ${current.outlineStyle}`;
          return 'ok';
        },
        { timeout: 15_000, message: 'theme toggle normal hover style changed' },
      )
      .toBe('ok');

    await page.mouse.move(0, 0);
    await expect
      .poll(
        async () => {
          const current = await state();
          if (current.hovered) return 'still hovered';
          if (current.borderColor !== unfocused.borderColor) {
            return `border ${current.borderColor} != baseline ${unfocused.borderColor}`;
          }
          return 'ok';
        },
        { timeout: 15_000, message: 'theme toggle did not leave hover style' },
      )
      .toBe('ok');

    // Keyboard focus shows the 2px accent outline with a 2px offset.
    expect(await tabUntil(page, THEME_SELECTOR), 'Tab never reached the theme toggle').toBe(true);
    await expect
      .poll(
        async () => {
          const current = await state();
          return hasFocusOutline(current) ? 'ok' : outlineSummary(current);
        },
        { timeout: 15_000, message: 'theme toggle has no visible focus outline' },
      )
      .toBe('ok');

    // Hovering the keyboard-focused toggle must not hide the focus outline (issue #125).
    await toggle.hover();
    const expectFocusedHoverOutline = async (theme) => {
      await expect
        .poll(
          async () => {
            const current = await state();
            if (current.theme !== theme) return `theme ${current.theme} != ${theme}`;
            if (current.switching) return 'theme switching';
            if (!current.hovered) return 'not :hover';
            if (!hasFocusOutline(current)) return outlineSummary(current);
            return 'ok';
          },
          { timeout: 15_000, message: `theme toggle focus outline hidden while hovered in ${theme} theme` },
        )
        .toBe('ok');
    };

    await expectFocusedHoverOutline('light');

    await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(readTheme), { timeout: 15_000 }).toBe('dark');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('is-theme-switching')), {
        timeout: 15_000,
      })
      .toBe(false);
    await expectFocusedHoverOutline('dark');

    // Toggling back leaves the profile in Light and re-checks the outline after the reverse transition.
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(readTheme), { timeout: 15_000 }).toBe('light');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.classList.contains('is-theme-switching')), {
        timeout: 15_000,
      })
      .toBe(false);
    await expectFocusedHoverOutline('light');
  });

  for (const { path, id } of HUD_ROUTES) {
    test(`${path}: Tab reaches the HUD toggle with a visible focus style`, async ({ page }) => {
      await page.goto(path);
      await waitForReady(page, id);

      const unfocused = await page.evaluate(focusSignature, HUD_TOGGLE_SELECTOR);
      expect(await tabUntil(page, HUD_TOGGLE_SELECTOR), 'Tab never reached the HUD toggle').toBe(true);
      await expectVisibleFocus(page, HUD_TOGGLE_SELECTOR, unfocused);
    });
  }

  test('spectrum: Enter and Space both toggle the HUD', async ({ page }) => {
    await page.goto('/spectrum');
    await waitForReady(page, 'spectrum');

    expect(await tabUntil(page, HUD_TOGGLE_SELECTOR)).toBe(true);
    const toggle = page.locator(HUD_TOGGLE_SELECTOR);
    const initial = await toggle.getAttribute('aria-expanded');

    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', initial === 'true' ? 'false' : 'true');

    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-expanded', initial);
  });
});

// ---------------------------------------------------------------------------
// AC5: axe-core scan per route; fails only on serious or critical violations.
// ---------------------------------------------------------------------------

function summarizeViolation({ id, impact, help, nodes }) {
  const targets = nodes.slice(0, 3).map((node) => node.target.join(' '));
  return `${id} (${impact}): ${help}; ${nodes.length} node(s), e.g. ${targets.join(' | ')}`;
}

test.describe('axe accessibility', () => {
  for (const { path, id } of ROUTES) {
    test(`${path} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(path);
      await waitForReady(page, id);

      const { violations } = await new AxeBuilder({ page })
        // Third-party YouTube embed on CGI detail pages (src/routes/CgiDetailRoute.js). Its ARIA markup is
        // generated by YouTube and out of our control; the iframe is the only node excluded from the scan.
        .exclude('iframe.cgi-viewport-video[src^="https://www.youtube.com/embed/"]')
        .analyze();
      const blocking = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');

      expect(blocking.map(summarizeViolation)).toEqual([]);
    });
  }
});
