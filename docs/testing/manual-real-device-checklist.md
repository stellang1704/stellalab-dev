# Manual Real-Device Checklist

Companion to [`docs/specs/e2e-cross-platform-test-suite.md`](../specs/e2e-cross-platform-test-suite.md) (issue #100). The Playwright suite covers Blink, Gecko, and WebKit engines, the viewport matrix, links, keyboard access, and axe checks. This checklist covers the gaps browser automation cannot reproduce; walk it before submitting the portfolio.

## Why These Checks Are Manual

| Device class | Why automation cannot cover it |
|---|---|
| Real iPhone Safari | Playwright's WebKit build is not real Safari: it is not iOS Safari's browser shell or engine integration, Apple GPU/Metal WebGL path, dynamic Safari address bar and safe-area viewport behavior, or real touch hardware and finger gestures. |
| Real macOS Safari | Playwright WebKit on Windows is not real Safari on macOS: it does not exercise Apple GPU/Metal WebGL, real macOS Retina/HiDPI display scaling and compositing, native trackpad/wheel input, or Safari's own CSS and compositing behavior (`-webkit-backdrop-filter`, `100dvh`, native scrollbars). |
| Laptop with integrated GPU | Default smoke Chromium projects force SwiftShader (software GL); the viewport matrix, phone, and low-end Chromium projects use new headless Chromium (hardware WebGL when available, SwiftShader fallback). Neither path is the target laptop's real integrated-GPU driver, frame pacing, GPU memory, or Windows display scaling (125–150%). The opt-in headed Edge/Chrome branded profile is local-only and does not replace the target laptop. |
| Mid-range Android phone | Playwright phone viewports are emulated on Chromium, Firefox, and WebKit (viewport sizes, DPR 1–3, synthetic touch), not a real phone: they cannot reproduce real touch hardware, Android Chrome's dynamic browser chrome/viewport, lower-end mobile GPU/CPU performance, or memory pressure. The low-end profile uses throttled new headless Chromium (hardware WebGL when available, SwiftShader fallback) and reports metrics only; the branded profile is local-only headed Edge/Chrome on a desktop GPU. |

## Pre-Submission Sequence

Run in this order from the repository root:

1. **Full Playwright suite against the local production preview:** `npm run test:e2e`. With `BASE_URL` unset, `playwright.config.js` builds the site and serves `npm run preview` at `http://localhost:4173` automatically.
2. **Same suite against the live deployment:** `BASE_URL=https://stellalab.dev npm run test:e2e` (bash/macOS/Linux), or `$env:BASE_URL="https://stellalab.dev"; npm run test:e2e` (Windows PowerShell). Setting `BASE_URL` skips the local preview server and points every test at the live site; deploy the build under test first.
3. **Walk this manual checklist** on the four device classes below and record each result.

Optional local-only profiles (not part of the default suite): `npm run test:e2e:branded` (headed Edge/Chrome on a desktop GPU, needs a desktop session) and `npm run test:e2e:low-end` (report-only Chromium timing and payload metrics).

## Device Checks

Unless a row says otherwise, every route below checks the same baseline: wait for **READY** (loader gone, content visible, no error banner), switch **Light ↔ Dark** theme, confirm **no horizontal overflow or header/HUD overlap**, and confirm text stays **readable** without zooming.

### 1. Real iPhone Safari

**Why manual:** Real Safari on iOS with Apple GPU/Metal rendering, dynamic Safari address bar and safe-area insets, real touch hardware, and iOS touch gestures. Playwright WebKit is not real Safari.

| Date | Device model | OS | Browser version | Result |
|---|---|---|---|---|
|  |  |  |  |  |

| Route | What to check |
|---|---|
| `/` | READY; CV button opens/downloads `/Stella-Nguyen-CV.pdf`. |
| `/spectrum` | READY; still-life 3D renders; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/spatial-imaging` | READY; calibration target and drone 3D render; switch Mode → Diorama scan to check the diorama scan; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/robotic-arm` | READY; robotic arm 3D renders; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/cgi` | READY; collection cards and thumbnails render; cards open detail routes. |
| `/cgi/core-axis` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/glass-horizon` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/echoes-of-nature` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/synthetic-visions` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/between-worlds` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/beneath-the-surface` | READY; themed hero image, asset budget table, gallery lightbox, and pager render and work. |
| `/about` | READY; profile, skills, and experience text are readable. |
| `/__unknown-route__` | READY; 404 panel ("Route not found in spatial index") and recovery links work. |

- [ ] Portrait and landscape on the 3D Pillars: HUD bottom-sheet drawer expands, collapses, and stays clear of the model; notch/Dynamic Island and the Safari toolbar never cover controls or the canvas.
- [ ] Dragging to orbit does not scroll or bounce the page or trigger pull-to-refresh.
- [ ] Detail gallery lightbox opens, steps, pinch-zooms/pans, and closes by touch.

### 2. Real macOS Safari

**Why manual:** Real Safari on macOS with Apple GPU/Metal WebGL, real macOS Retina/HiDPI display scaling and compositing, native trackpad/wheel input, and Safari's compositing/CSS behavior. Playwright WebKit is not real Safari.

| Date | Device model | OS | Browser version | Result |
|---|---|---|---|---|
|  |  |  |  |  |

| Route | What to check |
|---|---|
| `/` | READY; CV button opens/downloads `/Stella-Nguyen-CV.pdf`. |
| `/spectrum` | READY; still-life 3D renders; drag/trackpad orbit; HUD panel toggles; theme switch inside the 3D scene. |
| `/spatial-imaging` | READY; calibration target and drone 3D render; switch Mode → Diorama scan to check the diorama scan; drag/wheel orbit and zoom; HUD panel toggles; theme switch inside the 3D scene. |
| `/robotic-arm` | READY; robotic arm 3D renders; drag/wheel orbit and zoom; HUD panel toggles; theme switch inside the 3D scene. |
| `/cgi` | READY; collection cards and thumbnails render; cards open detail routes. |
| `/cgi/core-axis` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/glass-horizon` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/echoes-of-nature` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/synthetic-visions` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/between-worlds` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/beneath-the-surface` | READY; themed hero image, asset budget table, gallery lightbox, and pager render and work. |
| `/about` | READY; profile, skills, and experience text are readable. |
| `/__unknown-route__` | READY; 404 panel ("Route not found in spatial index") and recovery links work. |

- [ ] Frosted overlays/toasts render correctly, scrollbars look correct in both themes, and dynamic viewport height does not clip fixed controls.
- [ ] Trackpad two-finger scrolling, wheel zoom in the 3D scenes, and the detail gallery lightbox zoom/pan feel correct.
- [ ] Resizing the window or moving between built-in and external displays keeps the 3D canvas crisp without stretching or blurring.

### 3. Laptop with Integrated GPU

Use a laptop with an integrated GPU (e.g., Intel/AMD iGPU), hardware acceleration enabled, in Edge or Chrome, at a typical laptop viewport (1366×768) and—if available—125–150% OS display scaling.

**Why manual:** Real hardware WebGL2 through the integrated GPU driver, real Windows display scaling (125–150%), and real compositor performance; default smoke Chromium forces SwiftShader software GL, and the new headless Chromium used by the viewport matrix and low-end profile (hardware WebGL when available, SwiftShader fallback) is not the target laptop.

| Date | Device model | OS | Browser version | Result |
|---|---|---|---|---|
|  |  |  |  |  |

| Route | What to check |
|---|---|
| `/` | READY; CV button downloads `/Stella-Nguyen-CV.pdf`. |
| `/spectrum` | READY; still-life 3D renders; mouse/trackpad orbit; HUD panel toggles; theme switch inside the 3D scene. |
| `/spatial-imaging` | READY; calibration target and drone 3D render; switch Mode → Diorama scan to check the diorama scan; drag/wheel orbit and zoom; HUD panel toggles; theme switch inside the 3D scene. |
| `/robotic-arm` | READY; robotic arm 3D renders; drag/wheel orbit and zoom; HUD panel toggles; theme switch inside the 3D scene. |
| `/cgi` | READY; collection cards and thumbnails render; cards open detail routes. |
| `/cgi/core-axis` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/glass-horizon` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/echoes-of-nature` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/synthetic-visions` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/between-worlds` | READY; YouTube media viewport, gallery/lightbox, and prev/next pager work. |
| `/cgi/beneath-the-surface` | READY; themed hero image, asset budget table, gallery lightbox, and pager render and work. |
| `/about` | READY; profile, skills, and experience text are readable. |
| `/__unknown-route__` | READY; 404 panel ("Route not found in spatial index") and recovery links work. |

- [ ] 3D Pillars render with the hardware GPU and remain responsive; no blank/black canvas, no visible stutter or compositor glitches.
- [ ] HUD panel opens/closes without covering the 3D scene; layout holds at 1366×768 and 125–150% scaling (no clipping or horizontal scroll).
- [ ] WebGL renderer is not a software rasterizer (checked via browser GPU info if the scene looks slow).

### 4. Mid-range Android Phone

Use a physical mid-range Android phone (360×800-class viewport) in Chrome, in portrait and at least one landscape check on the 3D Pillars.

**Why manual:** Real touch hardware, real mid-range mobile GPU/CPU performance and memory limits, and Android Chrome's dynamic browser chrome/viewport. Emulated phone viewports run on Chromium, Firefox, and WebKit with synthetic touch and DPR; the low-end profile throttles new headless Chromium (hardware WebGL when available, SwiftShader fallback) and reports metrics only.

| Date | Device model | OS | Browser version | Result |
|---|---|---|---|---|
|  |  |  |  |  |

| Route | What to check |
|---|---|
| `/` | READY; CV button opens/downloads `/Stella-Nguyen-CV.pdf`. |
| `/spectrum` | READY; still-life 3D renders; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/spatial-imaging` | READY; calibration target and drone 3D render; switch Mode → Diorama scan to check the diorama scan; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/robotic-arm` | READY; robotic arm 3D renders; touch-drag orbit; HUD drawer expands/collapses; theme switch inside the 3D scene. |
| `/cgi` | READY; collection cards and thumbnails render; cards open detail routes. |
| `/cgi/core-axis` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/glass-horizon` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/echoes-of-nature` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/synthetic-visions` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/between-worlds` | READY; YouTube media viewport, gallery drag/lightbox, and prev/next pager work. |
| `/cgi/beneath-the-surface` | READY; themed hero image, asset budget table, gallery lightbox, and pager render and work. |
| `/about` | READY; profile, skills, and experience text are readable. |
| `/__unknown-route__` | READY; 404 panel ("Route not found in spatial index") and recovery links work. |

- [ ] Portrait and landscape 3D Pillars: touch-drag orbit works without page scroll, bounce, or accidental pull-to-refresh; HUD bottom-sheet toggles/drags and a canvas tap dismisses it.
- [ ] Touch targets are easy to hit; Android Chrome's address bar showing/hiding does not clip the HUD, nav, or 3D canvas.
- [ ] Detail gallery lightbox opens, steps, pinch-zooms/pans, and closes by touch.
- [ ] Pages stay responsive after cycling through routes; no tab crash, reload, or multi-second stall on the mid-range device.
