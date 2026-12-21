# Cross-Platform End-to-End Test Suite

## Problem Statement

The portfolio is sent to the multinational IMLEX admission committee, whose reviewers in Europe and Asia open it on whatever machine they have: Windows laptops with Chrome or Edge at 125–150% display scaling, MacBooks with Safari, 1080p and 2K desktop monitors, and sometimes a phone after tapping a link in an email. A broken layout, a blank 3D canvas, or a console error on any one of these setups hurts the first impression, and the maintainer has no way to find out before a reviewer does.

Today the repository has only Node unit tests (`node --test`), the `verify:math` numerical checks, and a one-off Playwright load-measurement script. Nothing exercises the built site in real browser engines, at real viewport sizes, or through real user interaction. The 3×3 responsive matrix from the responsive-adaptation spec is a manual checklist only.

## Solution

Add a repeatable Playwright end-to-end suite that loads the built site in the three browser engines (Blink, Gecko, WebKit) plus branded Edge and Chrome, at a matrix of laptop, desktop, tablet, and phone viewports. The suite asserts that every route reaches READY without errors, that layouts hold, that 3D Pillars render and respond to input, that links and the CV resolve, and that accessibility and reduced-motion behavior are sound. It also produces a screenshot gallery for human visual review and report-only timing and payload metrics for a simulated low-end device.

The same suite runs against the local production preview by default and against the live deployment when pointed at it. A small smoke subset runs in CI on pull requests. Real-device checks that browser automation cannot reproduce (real Safari, real GPUs) are covered by a manual checklist. Desktop and laptop setups are P0; mobile is P1 (must be usable and unbroken, not pixel-perfect).

## User Stories

1. As the maintainer, I want one command that runs the full cross-browser, cross-viewport suite against the local preview build, so that I can verify the portfolio before sending it to the committee.
2. As the maintainer, I want to point the same suite at the live deployment via a base URL, so that I can verify Vercel rewrites, cache headers, and CDN delivery right before submission.
3. As the maintainer, I want every route (Home, the three HUD Pillars, CGI, every CGI project detail, About, and a 404 URL) checked in Blink, Gecko, and WebKit, so that no engine-specific breakage reaches a reviewer.
4. As the maintainer, I want each route to be considered loaded only when the loader reports READY, so that tests never assert against a half-mounted scene.
5. As the maintainer, I want any console error, uncaught page error, or failed same-origin request to fail the test, so that silent runtime errors are caught.
6. As the maintainer, I want a small, commented allowlist for known harmless test-environment noise (for example, analytics not loading on local preview, software-GL performance warnings), so that the strict error gate does not produce false failures.
7. As a reviewer on a 1366×768 Windows laptop, I want the site to render without clipping or horizontal scroll, so that I can read and navigate every page.
8. As a reviewer on a 1920×1080 display at 125% Windows scaling (1536×864 CSS px at DPR 1.25), I want layouts and 3D framing to hold, so that the portfolio looks intentional on common scaled displays.
9. As a reviewer on a MacBook (1440×900 at DPR 2), I want crisp rendering and correct layout, so that the portfolio looks polished on Retina screens.
10. As a reviewer on a 1080p or 2K monitor, I want content to stay well composed on wide viewports, so that the site does not look stretched or empty.
11. As a reviewer on an iPad in landscape (1024×768 at DPR 2, touch), I want touch-appropriate layout and controls, so that the site is usable on a tablet.
12. As a reviewer opening the email link on an iPhone (390×844 at DPR 3) or Android phone (360×800 at DPR 3), I want no horizontal overflow and no navigation overlapping content, so that the site is readable on a phone.
13. As a phone visitor in landscape (844×390), I want the 3D Pillar HUD to remain usable and not cover the scene, so that I can still inspect it.
14. As the maintainer, I want every page checked in both Light and Dark themes, so that neither theme ships broken contrast or layout.
15. As the maintainer, I want a screenshot captured for every route × viewport × engine × theme cell, so that I can visually review the whole matrix in one report.
16. As the maintainer, I want the suite to avoid pixel-diff baselines, so that nondeterministic 3D and animation frames never cause flaky failures.
17. As a reviewer opening a 3D Pillar, I want the canvas to actually draw the scene (not a blank or single-color frame), so that the main showcase is visible.
18. As a reviewer, I want dragging with a mouse or a touch gesture on the 3D canvas to orbit the camera, so that the scenes are interactive.
19. As a phone visitor, I want the HUD collapse/expand toggle to work and report its state, so that I can uncover the scene.
20. As a reviewer, I want switching theme while inside a 3D scene to work without errors, so that the theme toggle is safe everywhere.
21. As a reviewer who navigates back and forth between routes many times, I want the site to stay error-free and responsive, so that leaked listeners or WebGL resources do not degrade the session.
22. As a reviewer, I want every internal link to resolve and the CV PDF to download, so that no click leads to a dead end.
23. As the maintainer, I want external links (GitHub, Coursera, CS50, YouTube, colour-science) checked in warning mode, so that bot-blocking 403/429 responses are reported without failing the suite.
24. As a reviewer with `prefers-reduced-motion: reduce` enabled, I want every route to load and remain usable, so that reduced motion never breaks the experience.
25. As a keyboard-only reviewer, I want to reach and operate the navigation, theme toggle, and HUD controls with Tab and Enter/Space and see a visible focus indicator, so that the site is keyboard accessible.
26. As a reviewer using assistive technology, I want each route scanned with axe for serious and critical violations, so that accessibility barriers are found before submission.
27. As a reviewer on Windows using branded Edge or Chrome with a real GPU, I want the 3D Pillars to render with hardware WebGL, so that the most common reviewer setup is verified beyond software GL.
28. As the maintainer, I want a low-end profile (Chromium, 4× CPU slowdown, Fast 4G network) to record time-to-READY and transferred megabytes per route, so that I can see how a slow machine far from the CDN experiences the site.
29. As the maintainer, I want low-end metrics to be report-only, so that software-GL timing noise never fails the suite.
30. As the maintainer, I want a fast smoke subset to run in CI on every pull request, so that regressions are caught without waiting for the full matrix.
31. As the maintainer, I want a manual real-device checklist for iPhone Safari, macOS Safari, an integrated-GPU laptop, and a mid-range Android phone, so that the gaps browser automation cannot cover are still verified.
32. As the maintainer, I want the first full run summarized as a findings report that I approve before any bug issues are filed, so that I control which findings become tickets.
33. As the maintainer, I want end-to-end tests kept separate from the Node unit tests, so that `npm test` stays fast and unchanged.

## Implementation Decisions

- **Runner:** Adopt `@playwright/test` as a dev dependency, using its projects for the browser × viewport matrix, its HTML reporter, and on-failure screenshots and traces. Add `@axe-core/playwright` for accessibility scans. The existing `playwright-core` measurement script stays as is.
- **Single seam:** Tests drive the built site through a real browser at a configurable base URL and observe only behavior that already exists. No test hooks are added to application code:
  - READY: the body loses the `is-loading` class.
  - Errors: Playwright `console`, `pageerror`, and `response` events.
  - Overflow: document scroll width exceeds client width.
  - Canvas rendering: an element screenshot of the WebGL canvas is not a single uniform color. Direct WebGL pixel readback is not used, because the drawing buffer is not preserved.
  - HUD state: `aria-expanded` on the HUD toggle.
  - Theme: the theme toggle control and the persisted theme value.
- **Targets:** The default base URL is the local production preview, which the config starts automatically. An environment variable overrides it to the live deployment for a pre-submission run.
- **Route list:** Derived from the canonical Route Manifest and CGI project data (Home, Spectrum, Spatial Imaging, Robotic Arm, CGI, six CGI project detail pages, About) plus one unknown URL for the 404 view. This avoids a duplicated, drifting list.
- **Engine projects:** chromium, firefox, and webkit (bundled engines) run the full matrix. Branded `msedge` and `chrome` channels run a headed desktop smoke with GPU enabled, local only. A `low-end` Chromium project applies CDP CPU throttling (4×) and Fast 4G network emulation (~150 ms latency, ~9 Mbps) and records metrics only.
- **Viewport matrix:**

  | Tier | Viewport | DPR | Touch |
  |---|---|---|---|
  | P0 | 1366×768 | 1 | no |
  | P0 | 1536×864 | 1.25 | no |
  | P0 | 1440×900 | 2 | no |
  | P0 | 1920×1080 | 1 | no |
  | P1 | 2560×1440 | 1 | no |
  | P1 | 1024×768 | 2 | yes |
  | P1 | 390×844 | 3 | yes |
  | P1 | 360×800 | 3 | yes |
  | P1 | 844×390 (landscape phone) | 3 | yes |

  Firefox does not support `isMobile`, so Gecko mobile cells emulate viewport size (and touch where supported) only.
- **Error gate:** Same-origin 4xx/5xx responses, console errors, and page errors fail the test, except entries matched by a small regex allowlist. Each allowlist entry carries a comment explaining why it is harmless.
- **External links:** Checked with a lightweight request and reported as warnings; never failing. Internal links and the CV PDF must return 200.
- **No visual baselines:** Screenshots are attached to the report for human review only. No pixel-diff assertions are made.
- **3D interaction depth:** Smoke plus basic interaction (canvas non-blank, pointer/touch drag orbit, HUD toggle on narrow viewports, theme switch inside a scene, repeated route cycling). Scene-specific logic (IK stations, Spectrum bands) remains covered by unit tests and `verify:math`.
- **CI:** An `e2e-smoke` job runs the routes smoke (`e2e/routes.spec.js`) across the three bundled engines at 1366×768 (`chromium`, `firefox`, `webkit`) and their 390×844 phone projects (`chromium-pillar-phone`, `firefox-pillar-phone`, `webkit-pillar-phone`) on pull requests and pushes to main. `pillar-interactions.spec.js` and `links-a11y.spec.js` remain in local full runs; the full viewport matrix, branded GPU channels, and the low-end profile also stay local.
- **Separation:** End-to-end tests use the `*.spec.js` suffix and a dedicated npm script, so the existing `node --test` glob for `*.test.js` never picks them up. The Playwright report and test-results output directories are git-ignored.
- **Findings workflow:** The first full run produces a findings report in the local scratchpad (never committed). Bug issues are filed only after the maintainer approves the report. No fixes are made as part of this spec.

## Testing Decisions

- A good test here asserts observable behavior a reviewer would notice: the page reached READY, nothing errored, nothing overflowed or overlapped, the canvas drew something, the control changed state, and the link resolved. It never asserts internal CSS class names beyond the existing public state signals, Three.js internals, or exact pixel values.
- Covered surfaces: every route in the Route Manifest, the shared HUD shell and theme toggle, the loader READY signal, and the static assets (CV PDF, models, images) served from the public directory.
- Prior art: the existing Playwright measurement script (READY detection via the `is-loading` class, SwiftShader launch flags, CDP network instrumentation) and the `node --test` unit suites for the router, loader, theme, and viewport helpers.
- Known limits, stated honestly: default smoke Chromium projects force software GL (SwiftShader), while the viewport matrix, phone, and low-end Chromium projects use new headless Chromium with hardware WebGL when available and SwiftShader fallback, so timing and GPU behavior are still not representative. Playwright's WebKit on Windows is not real Safari. CPU throttling is Chromium-only and does not emulate core counts or GPUs. These gaps are covered by the [manual real-device checklist](../testing/manual-real-device-checklist.md).

## Out of Scope

- Fixing any defect the suite finds. Each finding becomes its own approved issue.
- Pixel-diff visual regression baselines.
- Scene-logic end-to-end tests (IK station solving, Spectrum band math) beyond basic interaction.
- Paid cloud device farms (BrowserStack, Sauce Labs) and real-device automation.
- Payload budget enforcement, which is tracked separately in #83.
- Legacy browsers without WebGL2 or ES modules.

## Further Notes

- Reviewers likely skew toward desktop and laptop setups; prioritize P0 viewport failures over P1.
- The branded GPU smoke needs a desktop session and cannot run in CI.
- Related: `responsive-cross-browser-adaptation.md` defines the responsive behavior this suite verifies.
