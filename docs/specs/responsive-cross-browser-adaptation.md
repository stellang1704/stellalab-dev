# Responsive Layout, Viewport Resize & Cross-Browser Adaptation

## Problem Statement

Visitors access `stellalab.dev` across diverse viewports (mobile phones at 375–430 px, tablets at 768–1024 px, short laptops at 1280×720 / 1366×768 or 125–150% OS display scaling, desktop monitors at 1440 px, and ultrawide displays at 1920 px+) and across all three major browser rendering engines (Blink, WebKit, and Gecko).

Currently, the application exhibits several concrete adaptation gaps:

1. **Short-laptop clipping on Home:** Locking the Home route to a fixed viewport height with hidden overflow at widths above 900 px clips the bottom of the pillar cards and footer on shorter screens or scaled laptop displays with no way to scroll.
2. **WebKit / iOS viewport & glassmorphism inconsistencies:** Full-height layouts rely on static `100vh` without `100dvh` or safe-area insets, causing dynamic browser toolbars and notches on iOS Safari to clip or overlap content; several frosted surfaces lack `-webkit-backdrop-filter`.
3. **Gecko (Firefox) Light Theme scrollbar mismatch:** Custom Firefox scrollbar colors currently only reflect the Dark Theme palette.
4. **Mobile & Tablet layout collisions:** On narrow phones (375–430 px), wrapping navigation items can exceed the fixed top padding and overlap page headings or 3D HUD panels. On mobile 3D case studies, the overlay panel consumes up to 60% of the viewport height with no collapse control, obstructing the interactive canvas, while keyboard-only flight hints (`WASD / Q-E`) still appear on touch-only devices.
5. **Dynamic DPR & resize drift:** The shared WebGL renderer sets `devicePixelRatio` only once at initialization and never updates when a window moves across displays of different DPI or changes browser zoom. Interactive 3D raycasting assumes the canvas spans the full window without accounting for bounding-rect offsets, and 2D look-development canvases do not re-render when the viewport resizes.

## Solution

Establish a unified responsive and cross-browser adaptation layer covering **3 canonical viewport tiers (`390px` Mobile, `768px` Tablet, `1440px` Desktop + `1920px+` Ultrawide)** across **all 3 browser engines (`Blink`, `WebKit`, `Gecko`)**:

- Adopt dynamic viewport units (`100dvh` with `100vh` fallback), safe-area insets, complete vendor prefixes, and theme-aware Firefox scrollbars, while allowing the Home route to scroll naturally whenever viewport height is too short to fit its content cleanly.
- Make WebGL pixel-ratio sync, pointer raycasting, and 2D viewport canvas rendering fully resilient to live window resizes, multi-monitor DPR transitions, and browser zoom changes.
- Adapt navigation, card grids, spacing, and touch targets for Mobile and Tablet viewports so no header overlaps page content and no horizontal overflow occurs.
- Provide a collapsible HUD drawer on narrow screens for all three interactive 3D routes, center the 3D camera framing when the HUD is collapsed or stacked, prevent unintended page scroll while dragging on the 3D canvas, and adapt keyboard vs. touch guidance automatically based on pointer capability.

## User Stories

1. As a desktop reviewer on a 1366×768 laptop or 150% Windows display scaling, I want the Home page to remain scrollable when its content exceeds viewport height, so that pillar cards and footer links are never clipped.
2. As an iOS Safari visitor, I want full-viewport routes and 3D canvases to use dynamic viewport height (`100dvh`) and respect safe-area insets, so that the address bar and home indicator never cover interactive controls.
3. As a Safari macOS or iOS visitor, I want frosted glass toasts and overlays to render with `-webkit-backdrop-filter`, so that visual polish matches Blink browsers.
4. As a Firefox visitor in Light Mode, I want scrollbars to match the monochrome light palette, so that Dark Mode violet scrollbar colors do not bleed into Light Mode.
5. As a multi-monitor desktop user dragging the browser window between a 2x Retina laptop display and a 1x external monitor, I want the WebGL renderer to automatically re-sync its capped pixel ratio, so that 3D scenes stay crisp without excessive GPU cost.
6. As a user zooming the browser in or out, I want 3D raycast picking and click-to-move navigation to remain accurately aligned with the cursor, so that interactive targets respond where I click.
7. As a visitor resizing the window while inspecting a CGI project detail page, I want the 2D look-development viewport canvas to redraw cleanly at the new dimensions, so that the artwork never stretches or blurs.
8. As a mobile phone visitor (375–430 px), I want the top navigation bar to never overlap the hero heading, case study header, or page content regardless of how links wrap.
9. As a tablet visitor (768–1024 px), I want the Home pillars and CGI project gallery to arrange into a balanced 2-column grid, so that cards use horizontal space effectively without cramped columns.
10. As a mobile visitor browsing About, CGI, and 404 routes, I want zero horizontal page overflow and comfortable touch targets (`≥ 40 px`), so that reading and tapping links feel effortless.
11. As a mobile visitor opening any of the three HUD Pillars (`/spectrum`, `/spatial-imaging`, `/robotic-arm`), I want a toggle button to collapse and expand the control HUD, so that I can inspect the scene or colour comparison unobstructed.
12. As a mobile visitor orbiting or zooming a 3D scene, I want touch gestures on the canvas to control the 3D camera without accidentally triggering browser pull-to-refresh or page bounce.
13. As a mobile visitor viewing a 3D Pillar with a collapsed HUD, I want the 3D subject to be centered in the viewport rather than offset for a desktop side panel, so that the model stays clearly framed.
14. As a touch-device visitor (`pointer: coarse`), I want touch-appropriate interaction hints instead of desktop `WASD / Q-E` keyboard prompts, so that on-screen instructions match my device.
15. As a maintainer, I want automated unit checks and a repeatable 3×3 verification matrix (`390px / 768px / 1440px` × `Blink / WebKit / Gecko`), so that future UI or 3D changes do not introduce responsive regressions.

## Implementation Decisions

- **Viewport & Engine Parity Layer:**
  - Upgrade full-viewport height rules to pair `100vh` fallback with `100dvh`, add `viewport-fit=cover` to the document viewport meta tag, and apply `env(safe-area-inset-*)` padding where fixed chrome meets screen edges.
  - Gate fixed-viewport locking on the Home route behind both a minimum width and a minimum height media query (e.g., `min-width: 901px` and `min-height: 780px`), allowing natural vertical scroll on shorter laptops while keeping tall desktop viewports locked.
  - Add missing `-webkit-backdrop-filter` declarations to every frosted overlay and add a Light Theme `scrollbar-color` rule inside the Firefox `@supports` block.
- **Dynamic DPR, Resize & Coordinate Normalization:**
  - Extend the shared scene manager so `resize()` recalculates `Math.min(window.devicePixelRatio || 1, 2)` and subscribes to `matchMedia` resolution changes (`(resolution: <dpr>dppx)`) to detect cross-monitor moves and browser zoom changes.
  - Introduce a shared helper to convert pointer client coordinates into normalized device coordinates (NDC) relative to `canvas.getBoundingClientRect()`, replacing raw `window.innerWidth` / `window.innerHeight` division in interactive 3D routes.
  - Attach a throttled/resize-driven redraw hook for the 2D CGI look-development viewport canvas with proper cleanup on route unmount.
- **Mobile & Tablet Navigation and Content Layouts:**
  - Replace hardcoded mobile top padding assumptions with a compact, predictable mobile header height (or CSS custom property synced with header layout) so `#app` never collides with wrapped navigation items at 375–430 px.
  - Refine breakpoints cleanly into Mobile (`≤ 768px`), Tablet (`769px – 1024px`), Desktop (`1025px – 1920px`), and Ultrawide (`≥ 1921px`), ensuring 2-column grids on Tablet, 1-column stacks on Mobile, and `≥ 40 px` interactive tap targets.
- **Mobile 3D HUD Drawer & Touch Ergonomics:**
  - Enhance the shared case-study HUD container with a mobile-only collapse/expand toggle button (defaulting to collapsed or compact header bar on `≤ 768px`) that toggles a state class without breaking desktop side-panel layout.
  - Ensure 3D route view-offset calculations (such as horizontal camera offset for desktop HUD clearance) automatically reset to centered framing on narrow viewports (`≤ 900px`).
  - Set `touch-action: none` on the active WebGL canvas during 3D routes, and use `@media (pointer: coarse)` to swap keyboard-only flight hints (`WASD / Q-E`) for touch orbit/zoom guidance.

## Testing Decisions

- **Testing Philosophy:** Test observable, external behavior (pixel-ratio clamping, NDC coordinate conversion, HUD drawer toggle state, and viewport/layout invariants) rather than internal CSS class names or Three.js private fields.
- **Primary Testing Seams:**
  1. **Scene & Coordinate Seam:** Pure unit tests verifying capped DPR calculation across simulated `devicePixelRatio` transitions (`1 → 2 → 3 → 1.25`) and rect-relative NDC conversion under non-zero canvas offsets and resized dimensions.
  2. **HUD & Responsive Guard Seam:** Unit tests for the mobile HUD collapse/expand toggle behavior and automated checks verifying zero missing vendor prefixes / `100dvh` coverage and clean production builds, paired with a structured 3×3 manual/browser verification checklist (`390px`, `768px`, `1440px` across Blink, WebKit, and Gecko).
- **Prior Art:** Follow the existing `node --test` unit-test conventions established for theme resolution, router normalization, loader lifecycle, and robotic-arm forward kinematics.

## Out of Scope

- Native mobile app wrappers, PWA offline caching, or custom virtual thumbstick/D-pad controls for mobile WASD walking.
- Legacy browser support (Internet Explorer 11 or browsers without WebGL2 / ES modules).
- Redesigning the visual aesthetic, color palette, or 3D scene geometry beyond framing and viewport adaptation.

## Further Notes

- All 3D routes share a single `WebGLRenderer` instance; dynamic DPR updates must avoid recreating the WebGL context or leaking resize/media-query listeners across route transitions.
- Respect `prefers-reduced-motion: reduce` wherever responsive drawer transitions or animations are added.
