# Specification: Pixel-Art Cat Preloader & Asset Loading Overlay

## Problem Statement

As `stellalab-dev` transitions from lightweight procedural geometry scaffolds toward high-density 3D production assets (Draco-compressed `.glb` models and high-resolution textures), initial application boot and heavy route transitions risk leaving visitors staring at a blank screen or frozen viewport. Conversely, on fast route transitions where assets are already cached or procedural, an unconditional loading screen causes jarring visual flicker. Furthermore, a generic spinner fails to reflect the lab's creative-technology identity.

## Solution

Introduce a self-contained **Pixel-Art Cat Preloader & Asset Loading Overlay** that renders three purple pixel-art cats running in a staggered formation across a `#141416` (`Void`) backdrop, accompanied by a `JetBrains Mono` technical status readout and a thin glowing HUD progress bar.

The overlay operates across two coordinated modes:
1. **Initial Boot Choreography:** Displays immediately on first paint (zero external image dependencies) and runs for a minimum showcase window (~1.5 seconds) while the initial route mounts in the background. Progress is real work, not a timer: asset progress from the shared `LoadingManager`, then shader compile, then the first rendered frame. READY and `100%` appear only after that frame has been drawn; then the overlay fades out via GSAP.
2. **Debounced Route & Asset Loading:** Hooks into the SPA router and a shared `THREE.LoadingManager`. During route navigation, the overlay only appears if loading takes longer than `150ms` (preventing flashes on instantaneous routes). When triggered, it displays live asset progress and remains visible for at least `420ms` before fading out and halting its render loop to consume zero idle CPU/GPU resources.

## User Stories

1. As a first-time visitor or reviewer opening `stellalab.dev`, I want to immediately see a distinctive, high-craft pixel-art animation of three purple cats running above a technical status readout, so that the application feels responsive, intentional, and memorable from the first millisecond.
2. As a visitor on initial page load when the default route mounts quickly, I want the preloader to play for a minimum ~1.5-second boot sequence, so that the animation and initialization stages are readable rather than flashing off instantaneously.
3. As a visitor navigating between lightweight routes that resolve in under `150ms`, I want route transitions to happen directly without triggering the full-screen loading overlay, so that browsing remains fast and uninterrupted.
4. As a visitor navigating to a heavy 3D route (such as Spatial Imaging or Robotic Arm with large `.glb` files) that takes longer than `150ms`, I want the pixel-cat loading overlay to fade in smoothly and display real-time asset loading status and percentage progress, so that I know the browser is actively processing 3D data.
5. As a visitor viewing the loading overlay when a slow asset finishes just after the overlay appears, I want the overlay to remain visible for a brief minimum duration (~420ms) before fading out, so that the screen never flickers.
6. As a user viewing the site on a high-DPI / Retina display or mobile viewport, I want the pixel-art cats to render with crisp, unblurred pixel edges (`pixelated` scaling) and responsive centering, so that the retro pixel aesthetic remains sharp at any screen resolution.
7. As a user interacting with the 3D viewport after loading completes, I want the preloader's 2D canvas animation loop (`requestAnimationFrame`) and pointer interception to be completely stopped when hidden, so that 100% of frame budget and pointer events belong to the WebGL scene.
8. As a developer adding `GLTFLoader`, `DRACOLoader`, or `TextureLoader` pipelines to individual routes, I want a shared `THREE.LoadingManager` instance pre-wired to the loading overlay, so that asset progress and filenames automatically surface in the HUD readout without custom per-route boilerplate.
9. As a developer or automated verification script inspecting the application, I want a programmatic controller API to update status text, set progress percentages, or manually trigger/dismiss the loader, so that long-running GPU readback or compute tasks can also report status.

## Implementation Decisions

- **Zero-Dependency Pixel Matrix Rendering:**
  - The three cats are rendered onto a dedicated HTML5 2D `<canvas>` using an embedded 4-frame gallop sprite matrix (`20 × 12` logical pixels per frame) rather than external `.png` or `.gif` sprite sheets. This guarantees instant first-frame rendering with zero network latency.
  - Each frame encodes distinct color keys: Primary Coat (`B`), Highlight (`H`), Shadow (`S`), Eye (`E`), and Collar Accent (`N`).
- **Cat Formation & Palette Alignment:**
  - Three cats run horizontally in a right-facing formation along a shared ground baseline with scrolling dashed pixel markers and paw-kick pixel dust particles:
    - **Lead Cat (Right, `4x` pixel scale):** Electric Violet (`#826DF6`) coat, `#C4B5FD` highlight, `#4E3ABA` shadow, `#F4F4F6` eye, `#6FD3FF` collar tag (phase offset `0.0`).
    - **Middle Cat (Center, `4x` pixel scale):** Soft Periwinkle (`#A899FA`) coat, `#DDD6FE` highlight, `#6D58E0` shadow, `#141416` eye, `#826DF6` collar tag (phase offset `1.3`).
    - **Rear Kitten (Left, `3x` pixel scale):** Deep Violet (`#5B46D6`) coat, `#826DF6` highlight, `#38289C` shadow, `#6FD3FF` eye, `#A899FA` collar tag (phase offset `2.6`).
  - Animation cadence runs at a crisp retro `11 FPS` sprite step rate while dust particles and ground dashes interpolate smoothly per frame.
- **HUD Status & Progress Bar Typography:**
  - Positioned directly below the 2D canvas inside the `#141416` (`--bg-primary`) full-screen overlay.
  - Uses `JetBrains Mono` (`--font-mono`), uppercase tracking, a `//` accent prefix, a truncated status label, and a `tabular-nums` percentage readout (`00%`–`100%`).
  - A `2px` hairline track displays a glowing violet gradient progress bar.
- **Loader Controller & Lifecycle (`LoaderController`):**
  - Exposes `runInitialBoot(bootPromise, minDurationMs = 1500)` to coordinate initial application startup through the named stages `assets` (0-80 %, scaled from `LoadingManager` loaded/total) → `compile` (`SceneManager.compileView()`, 80 %) → `frame` (`SceneManager.firstFrame()`, 95 %) → READY (100 %). Routes without a WebGL scene resolve the last two at once (quick path).
  - Exposes `trackTask(taskPromise, label, debounceMs = 150)` used by the SPA Router during route swaps. If `taskPromise` settles before `150ms`, the overlay stays hidden. If it exceeds `150ms`, the overlay fades in and enforces a minimum `420ms` visible window before fading out.
  - Exposes a pre-bound `THREE.LoadingManager` (`onStart`, `onProgress`, `onLoad`, `onError`) and passes both `loader` and `loadingManager` into every route's `mount(ctx)` context.
  - Halts `requestAnimationFrame` and sets `pointer-events: none; visibility: hidden` as soon as the GSAP fade-out completes.

## Testing Decisions

- **Philosophy:** Tests verify observable behavior at the public interface seam of the loader controller and pure formatting/state helpers, without coupling to internal canvas draw calls or private DOM nodes.
- **Primary Seam Under Test (`LoaderController` & Pure State/Formatting Interface):**
  - **Sprite & Squad Integrity:** Verify that all 4 gallop frames have uniform matrix dimensions (`20 × 12`) and that all palette tokens used in frames exist in each of the 3 cats' palettes.
  - **Asset Status Formatting:** Verify that URLs passed from `THREE.LoadingManager` (including paths with query strings or nested directories) format deterministically into uppercase HUD status strings with `(loaded/total)` counts and clamp percentage progress to `[0, 100]`.
  - **Debounce & Minimum Display Timing:** Verify that `trackTask()` does not transition to visible state when a task resolves faster than the debounce threshold (`<150ms`), and does transition to visible state when a task exceeds the threshold.
- **Prior Art:** Follows the standalone Node verification pattern established for the pure mathematical engines (`verify:math`).

## Out of Scope

- Replacing procedural 3D meshes in Projects 01–03 with final `.glb` exports (covered in separate project milestones).
- Sound effects or audio playback during loading.
- Interactive mini-games inside the loading screen (the overlay is strictly non-interactive status feedback).

## Further Notes

- For debugging and design inspection, the singleton instance is attached to `window.__STELLALAB_LOADER__` so developers can invoke `__STELLALAB_LOADER__.show('TESTING ASSET LOAD...', 45)` or replay the boot sequence from the browser console at any time.
