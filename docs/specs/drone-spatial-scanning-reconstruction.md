# Specification: Real-Time Drone Spatial Scanning, 4-Sector Holographic Dioramas & 3D Point-Cloud Reconstruction (Pillar 02 — Spatial Imaging)

> **Status (2026-12-07): built.** The sections below describe the shipped Pillar 02. The Problem Statement records the original scaffold it replaced. Where the first draft of this spec differed from what was built (72 m dioramas, glass-and-edge hologram, flight collision, no procedural fallback), the text now follows the code.

## Problem Statement

In the original Pillar 02 (`Drone Spatial Scanning & Reconstruction`) scaffold, the core mathematical pipeline — rendering linear optical-axis depth (`D = -z_view`) into a `THREE.FloatType` render target and back-projecting pixels via pinhole camera intrinsics into OpenGL camera space (`-Z` forward, `+Y` up) and world space — is functional, but several visual, interactive, and performance limitations prevent the scene from reading as a high-precision computational imaging laboratory:

1. **Opaque Ground Truth Obscures Reconstructed Points & Occlusion Shadows:** The urban scan environment currently consists of 45 random opaque grey `BoxGeometry` meshes. Because the boxes are opaque, they visually fight with or hide the reconstructed 3D point cloud sitting on their surfaces, and viewers cannot clearly contrast the true underlying geometry against the **occlusion shadow zones** (areas behind stepped obstacles where sensor rays cannot reach).
2. **Single Generic Box Grid Instead of Diverse Geometric Regimes:** Testing a depth reconstruction pipeline on identical flat-topped boxes fails to showcase how linear `FloatType` optical-axis depth handles diverse real-world 3D geometries (such as continuous rolling terrain relief, oblique pitched roofs, courtyard canyons, and multi-level viaduct underpasses).
3. **Throttled 4 Hz Update Rate & Missing Interactive Sliders:** In scan mode, reconstruction is throttled to `4 Hz` (`scanTimer > 0.25s`), and the loop allocates a new `THREE.Color()` object for every point. Furthermore, the HUD only provides sliders for **Gimbal pitch** and **Gimbal yaw**; changing drone altitude requires keyboard input (`Q/E`), and there is no **Scan Resolution / Stride** slider to demonstrate in real time at 60 FPS how sensor ray density governs point count, lateral sampling footprint (`footprint`), and reconstructed span accuracy (`ΔX × ΔY`) versus planarity (`point-to-plane RMSE`).
4. **Unwieldy Default `CameraHelper` & Hidden 2D Z-Depth Buffer:** The sensor FOV visualization uses `THREE.CameraHelper(sensor)` extending all the way to `far = 120 m`, shooting four 120-meter lines across the scene. Meanwhile, the synthetic 2D `FloatType` depth image acquired by the drone's virtual camera exists only in offscreen GPU memory and is never shown to the evaluator.
5. **Placeholder Procedural Geometry vs. High-Tech Spatial Hologram Aesthetic:** The scene lacks the Palantir / Terra-Synapse LiDAR workstation aesthetic (isometric diorama plinth with coordinate axis markings, X-ray holographic wireframe ground truth, volumetric scanning frustum cone, glowing circular spectral point cloud shader, and a clean drop-in asset pipeline for custom Blender `.glb` diorama and drone models).

## Solution

Upgrade Pillar 02 into a **60 FPS Real-Time Spatial Scanning & LiDAR Hologram Laboratory** featuring a **4-Sector Geospatial Diorama Benchmark** (rendered as Holographic X-Ray Wireframes with full support for custom zero-texture Blender `.glb` models), a **4-Slider Real-Time HUD Control Suite**, a **Floating Viewport 2D Z-Depth Sensor Monitor**, and **Stride-Aware Geometric Calibration Telemetry**:

1. **4-Sector Geospatial Diorama Benchmarks + Hologram X-Ray Wireframe + `4.0m × 3.0m` Calibration Plane:**
   - Retain the canonical **`4.0m × 3.0m` Calibration Plane** at `5.0m` (`0°` fronto-parallel and `30°` yaw tilt) to maintain 100% compatibility with automated `verify-3d-math` assertions.
   - Replace the 45 random opaque boxes with a **4-Sector Geospatial Diorama Selector** (`#si-sector`) inspired by the four sector cities, where each diorama sits on a **Sliced Plinth** and tests a distinct **3D Geometric Scanning Regime**:
     1. **`FR // ST-ÉTIENNE` (`45°26'N 04°23'E` — Truss Canopy & Courtyard Occlusion):** Inspired by *Cité du Design* (*La Platine* long truss hall, *Tour Observatoire*, the Manufacture, the cathedral, mine headframes, spoil heaps and a tram line with catenary). Tests **enclosed courtyard occlusion shadows** and long horizontal roof spans.
     2. **`FI // JOENSUU` (`62°36'N 29°45'E` — Continuous Lakeland Terrain Relief):** Rolling terrain contours, a river channel with an arched bridge, forest, a stepped campus, the city hall and a church. Tests **continuous curved surface smoothness** (proving `FloatType` depth eliminates 8-bit quantization staircases on gentle hills).
     3. **`JP // TOYOHASHI` (`34°46'N 137°23'E` — High-Density Towers & Viaduct Discontinuity):** Tall high-rise towers, an elevated railway viaduct, the castle, the station, cylindrical silos and a river. Tests **extreme vertical depth discontinuities**, curved cylinder curvature, and multi-layer underpass occlusions.
     4. **`BE // LEUVEN` (`50°52'N 04°42'E` — Oblique Stepped Gables & Belfry Spire):** A square framed by pitched roofs and stepped gables, the town hall, a church, the belfry spire and the Dijle with bridges. Tests **oblique planar roof reconstruction** and fine spatial sampling (`stride`) along stepped ridge lines.
   - Render all ground-truth diorama meshes in one of two **Render Styles** (`#si-style`, shown in scan mode): **Hologram** (default) or **Matte** maquette. The scene also follows the site's light/dark theme.
     - During the offscreen **Sensor Z-Depth Pass**, ground-truth meshes render as solid depth occluders (`depthMaterial`) so foreground structures physically block rays from reaching background surfaces.
     - In Hologram style, the main **Viewport Render Pass** draws each mesh as a **glass `ShaderMaterial`** (`depthWrite: false`, `polygonOffset`), a **depth pre-pass** behind it, and crisp **`EdgesGeometry` line edges** with per-prefix colors for each theme. Scanned points hidden behind a surface are redrawn faintly as a **ghost point layer**, and the dark theme adds UnrealBloom.
     - Provide a **`Ground Truth`** toggle button on the HUD so evaluators can toggle the holographic reference geometry on/off at will to inspect the isolated point cloud and its occlusion voids.

2. **60 FPS Real-Time Reconstruction with 4 Synchronized HUD Sliders & WASD Flight:**
   - Equip the HUD with four continuous sliders:
     1. **`Drone altitude`** (`1.5 m` to `55 m`, synced bi-directionally with `Q / E` keys).
     2. **`Gimbal pitch`** (`-90°` nadir to `+30°`).
     3. **`Drone heading`** (`-180°` to `+180°`).
     4. **`Scan resolution`** (five tiers: `160×120` at stride 2, then `320×240`, `640×480`, `960×720`, `1280×960` at stride 1; defaults to `320×240` = `76,800` rays). Tiers from `640×480` up show a hardware-risk warning on weak devices.
   - Eliminate per-point object allocations in `scan()` by writing RGB values directly via a zero-allocation inline spectral colormap LUT (`Deep Cyan #1bd7ff → Electric Blue #4d8dff → Stella Indigo #826df6 → Magenta #d45bff → Amber Gold #ffb84d`) and passing `stride` into `backProjectDepthBuffer(...)`.
   - Trigger `scan()` immediately on any slider `input` event, sector switch, or active flight frame so the 3D point cloud, 2D Z-Depth monitor, and HUD metrics update smoothly at **60 FPS**.

3. **Stride-Aware Calibration Evaluation (`RMSE` vs. `ΔX × ΔY` Sampling Footprint):**
   - Extend `pixelFootprint(D, K, tiltDeg, stride = 1)` in the pure math module so that effective lateral sample spacing scales linearly with `stride`:
     $$\text{footprint}(D, K, \theta, s) = \frac{D \cdot s}{f_x \cdot \max(\cos\theta, 10^{-6})}$$
   - When the user drags the **Scan Resolution / Stride** slider in Calibration or Scan mode, update the live point count (`pts`), effective pixel footprint (`m`), **point-to-plane RMSE** (which remains `< 1e-4 m` across all strides due to 32-bit `FloatType` depth), and reconstructed spans **$\Delta X$ (truth `4.0 m`)** and **$\Delta Y$ (truth `3.0 m`)** on the HUD table in real time.
   - An optional **Sensor noise** toggle (calibration mode) adds seeded Gaussian depth noise with $\sigma = k z^2$ ($k = 2.4 \times 10^{-3}\,\mathrm{m^{-1}}$, stereo-style) and 16-bit (1 mm) quantization, and the table then reports clean and noisy RMSE side by side. Clean numbers and pass/fail thresholds are unchanged; the noise-free float depth remains a projection-invertibility check, not a sensor-accuracy claim.

4. **Volumetric Laser Frustum Cone & Glowing Circular Spectral Point Cloud Shader:**
   - Replace the 120-meter `THREE.CameraHelper` with a custom **Volumetric Sensor Frustum Cone** attached to the drone's `sensor` camera node, truncated to a clean visual range (`5.0 m` in Calibration mode, `16.0 m` in Scan mode) with glowing cyan/violet corner rays, a subtle translucent additive frustum volume, and a sensor target reticle frame.
   - Render the reconstructed point cloud using a soft circular glowing point sprite/shader with dynamic point size scaling (`baseSize * Math.pow(stride, 0.75)`) so sparse scans remain visually legible while dense `stride = 1` scans resolve sharp architectural edges.

5. **Floating Viewport `2D Z-Depth Sensor Feed` Workstation Monitor:**
   - Mount a floating glassmorphic **`2D Z-Depth Sensor Feed`** monitor at the **bottom-left of the viewport** (opposite the right-hand `.hud-shell` panel, leaving the central 3D diorama unobstructed).
   - Visible by default on route mount, with both a **`Z-Depth Feed`** toggle button in the HUD controls and a quick-close (`×`) button on the monitor header.
   - Renders the live `320 × 240` `FloatType` depth buffer onto a 2D `<canvas>` mapped with a normalized technical depth palette (near → far) plus a sensor crosshair reticle, active sector GPS badge (`FR // 45°26'N 04°23'E`, etc.), live `D_min / D_max` range readout, active resolution (`320×240 @ 1x`), and an elevation/depth colorbar legend.

6. **Zero-Texture Blender `.glb` Asset Pipeline for Custom 4-Sector Dioramas & Drone:**
   - The four dioramas and the drone are authored in Blender and shipped as Draco `.glb` files in `public/models/spatial/`: `sector_fr.glb`, `sector_fi.glb`, `sector_jp.glb`, `sector_be.glb` and `drone.glb`. They need no UV unwrapping or image textures. There is no procedural fallback: a failed load shows an asset retry banner (`loadGlbWithRetry`).
   - Sources live in `assets_src/spatial/` (`spatial_dioramas.blend`, `drone_v2.blend`) and are rebuilt from `tools/blender/` (`build_spatial_dioramas.py`, the `sector_*.py` scripts and the shared `diorama_kit.py`).
   - The route traverses imported diorama meshes by name prefix to generate both the solid depth-pass collider and the viewport hologram layers, and binds the named drone hierarchy nodes (`Gimbal_Yaw`, `Gimbal_Pitch`, `Rotor_*`).

7. **High-Density Miniature Maquette & Dynamic `Anim_*` Vehicles with 4-Plane Box Clipping:**
   - Each sector is a `72m × 72m` miniature (terrain `±35.6 m`, plinth `±36.6 m`) at `25–31k` triangles, about `250–285 KB` as Draco `.glb`.
   - Looping Blender keyframe animations (`Anim_*` prefix: trams, trains, streetcars, trucks, cars, buses, boats) are exported into the `.glb` and driven by `THREE.AnimationMixer`. A build-time clearance check keeps them from intersecting the scenery.
   - Apply **4-Plane Diorama Box Clipping** (`x, z ∈ [-35.7, +35.7]`, `DIORAMA_CLIP_PLANES`) to the viewport materials, the depth pre-pass and the point shaders so vehicles slice cleanly at the plinth boundary.

8. **Hand-Flown Drone with Collision, Compass & Adaptive Near Plane:**
   - In scan mode the drone flies with `WASD` / `Q / E` (on touch, by dragging the compass). Its collision is a sphere (`DRONE_RADIUS = 0.8 m`) against the scene triangles, inside flight bounds `x, z ∈ [-45, 45]`, `y ∈ [1.5, 55]`.
   - A compass in the HUD and a heading marker in the scene show where the drone faces.
   - The orbit camera's near plane follows the distance to the drone, `clamp(distance × 0.12, 0.03, 0.5) m`, so zooming close does not cut into the drone while far views keep their depth precision.

## User Stories

1. As a portfolio evaluator opening Pillar 02 (`/spatial-imaging`), I want to see a high-tech Palantir-style spatial scanning laboratory with an architectural diorama rendered in X-ray holographic wireframe, a hovering drone projecting a volumetric FOV frustum beam, a glowing spectral 3D point cloud, and a live 2D Z-Depth monitor in the bottom-left corner, so that the pipeline from virtual 2D depth sensor to 3D metric reconstruction is immediately clear and visually compelling.
2. As an evaluator clicking through the 4 **`Scan Sector`** buttons (**`FR St-Étienne`**, **`FI Joensuu`**, **`JP Toyohashi`**, **`BE Leuven`**), I want the diorama plinth to switch smoothly between four distinct architectural/topographic benchmarks with authentic GPS telemetry coordinates and tailored geometric challenges (courtyard trusses, rolling lakeland hills, vertical towers/viaducts, and oblique stepped gables), so that I can see how the reconstruction algorithm performs across different spatial topologies.
3. As an evaluator dragging any of the 4 HUD sliders (**Drone altitude**, **Gimbal pitch**, **Drone heading**, **Scan resolution**), I want the drone's pose, frustum beam, 2D Z-Depth monitor, and 3D back-projected point cloud to update continuously at 60 FPS without stutter, so that I can interactively probe how camera extrinsics and ray density affect 3D reconstruction.
4. As an evaluator comparing the reconstructed 3D point cloud against the **Ground Truth Wireframe** of the active sector diorama, I want to clearly observe points adhering tightly to visible roof, wall, and terrain surfaces while seeing completely empty **occlusion shadow zones** behind taller structures where the sensor's line of sight is blocked.
5. As an evaluator clicking the **`Ground Truth`** toggle button on the HUD, I want to hide or show the holographic wireframe reference model while keeping the reconstructed 3D point cloud visible, so that I can inspect the raw reconstructed point cloud in isolation or overlaid on the ground-truth geometry.
6. As an evaluator inspecting the floating **`2D Z-Depth Sensor Feed`** monitor at the bottom-left of the viewport, I want to see the live 2D optical-axis depth map (`D = -z_view`) captured by the drone's `FloatType` render target along with the active sector's GPS tag, `D_min`, `D_max`, and sensor resolution, and I want to be able to hide or reveal this monitor via either its corner `×` button or the HUD **`Z-Depth Feed`** toggle button.
7. As an evaluator testing the **`0° plane`** and **`30° tilt`** Calibration Plane presets (`4.0m × 3.0m` at `5.0m` distance), I want the HUD telemetry table to report `point-to-plane RMSE ≤ 1e-4 m` and lateral spans `ΔX` (`truth 4.0 m`) and `ΔY` (`truth 3.0 m`) within `2 × footprint`, proving that optical-axis depth back-projection preserves planarity and metric scale under both fronto-parallel and oblique viewing angles.
8. As an evaluator dragging the **Scan Resolution / Stride** slider from `1x (320×240)` down to coarser strides (`2x`, `3x`, `4x`) while viewing the calibration metrics, I want to see the point count (`pts`) decrease and the lateral span tolerance (`2 × footprint`) widen according to sampling theory while `point-to-plane RMSE` remains near zero (`< 1e-4 m`), demonstrating why 32-bit float depth eliminates depth quantization even at low spatial resolution.
9. As a user flying the drone with `WASD` (horizontal translation) and `Q / E` (altitude), I want the **Drone Altitude** slider on the HUD to stay synchronized with the drone's live `Y` coordinate and the point cloud to reconstruct smoothly in real time during flight.
10. As a 3D Artist exporting the 4 sector dioramas and `drone.glb` from Blender without UVs or image textures, I want the application to automatically apply the X-ray hologram material, `EdgesGeometry` glowing wireframe, and depth-pass occlusion to each sector's meshes and bind my drone's gimbal and rotors (with graceful procedural fallback if any `.glb` file is not yet placed in `public/models/`), so that I can focus 100% on 3D modeling and silhouette design.
11. As an automated verification runner executing `npm run verify:math` and `npm test`, I want all pure mathematical exports in `src/math/spatialImagingMath.js` and browser telemetry in `window.__STELLALAB_TELEMETRY__.routes['spatial-imaging']` to remain 100% backward-compatible and pass every threshold with zero console or WebGL errors.

## Implementation Decisions

- **Pure Math Module Extensions (`src/math/spatialImagingMath.js`):**
  - Preserve all existing function signatures (`intrinsicsFromFov`, `backProject`, `project`, `backProjectDepthBuffer`, `rgbaReadbackToDepth`, `makeCalibrationPlane`, `pointToPlaneDistance`, `pointToPlaneRMSE`, `planeSpans`, `synthesizePlaneDepth`, `pixelFootprint`, `evaluateCalibration`) so existing `verify-3d-math` checks require zero changes.
  - Define and export canonical metadata `SCAN_SECTORS = Object.freeze({ fr: {...}, fi: {...}, jp: {...}, be: {...} })` containing for each of the 4 benchmarks:
    - `id`: `'fr' | 'fi' | 'jp' | 'be'`
    - `code`: `'FR // ST-ÉTIENNE' | 'FI // JOENSUU' | 'JP // TOYOHASHI' | 'BE // LEUVEN'`
    - `shortLabel`: `'FR · St-Étienne' | 'FI · Joensuu' | 'JP · Toyohashi' | 'BE · Leuven'`
    - `gps`: `'45°26\'N 04°23\'E' | '62°36\'N 29°45\'E' | '34°46\'N 137°23\'E' | '50°52\'N 04°42\'E'`
    - `regime`: Short technical description of the geometric test regime (e.g., `'Truss Canopy & Courtyard Occlusion'`, `'Continuous Lakeland Terrain Relief'`, `'High-Density Towers & Viaduct Discontinuity'`, `'Oblique Stepped Gables & Belfry Spire'`).
    - `defaultDronePose`: `{ x, y, z, pitch, yaw }` tailored to frame each diorama optimally on selection.
  - Extend `pixelFootprint(D, K, tiltDeg = 0, stride = 1)` and `evaluateCalibration(points, count, plane, K, cameraDistance, stride = 1)` with an optional `stride = 1` parameter (defaulting to `1`) so `footprint = (D * stride) / K.fx / Math.max(Math.cos(tiltDeg * DEG2RAD), 1e-6)`.
  - Add an optional `outDepth` buffer parameter to `rgbaReadbackToDepth(rgba, width, height, channel = 0, outDepth)` so the 60 FPS scan loop reuses a single pre-allocated `Float32Array(W * H)` instead of allocating a new `Float32Array(76800)` on every scan frame.
  - Add a pure helper `computeDepthStats(depth, maxDepth)` returning `{ minDepth, maxDepth, validCount }` for the 2D Z-Depth monitor's live normalization and telemetry readout.
  - Add a pure zero-allocation RGB colormap helper `sampleSpectralColormap(t, outArray, offset)` mapping normalized elevation or depth `t ∈ [0, 1]` across the Palantir Terra-Synapse palette (`Deep Cyan #1bd7ff → Electric Blue #4d8dff → Stella Indigo #826df6 → Magenta #d45bff → Amber Gold #ffb84d`).

- **4-Sector Holographic Dioramas & Ground Truth Pipeline (`SpatialImagingRoute.js`):**
  - The four dioramas are Blender-authored `.glb` files (see Checklist 2 for the per-sector node trees); `SCAN_SECTORS[id].url` gives each path (`/models/spatial/sector_<id>.glb`), and each sector also carries a `camPose` for the orbit camera. Sectors load on demand in `spatial/dioramas.js` with `loadGlbWithRetry` and a retry banner on failure.
  - `spatial/dioramas.js` and `spatial/hologram.js` process each loaded sector by object-name prefix (see table B):
    - **Solid Occluder Meshes:** Kept in the group for the depth pass (`scene.overrideMaterial = dMat`). In the viewport they are drawn by the style's materials: matte maquette PBR, or the hologram glass shader.
    - **Edge Overlay (`EdgesGeometry`):** Extracted per mesh with a per-prefix crease angle (`18°–22°`), colored per prefix and theme (`STYLES` in `hologram.js`). On the light theme, `Anim_*` edges are thinned (`thinEdges`) so small vehicles do not clot.
    - **Depth Pass Exclusion:** Edge `LineSegments`, callout boxes, the plinth, inactive sectors, the point cloud, the ghost layer, the drone, and the frustum cone are excluded from the offscreen `rt` depth render so only the active sector's solid surfaces write optical-axis depth `D = -mv.z`.
    - **Build-time checks** (`diorama_kit.py`): `resolve_coplanar` pulls apart same-facing overlapping faces (they z-fight in the hologram), `check_clearance` (BVH) and `check_floating` run on every sector, and each sector stays within a `35,000`-triangle budget.
    - **Ground Truth Toggle:** Clicking `#si-wire-toggle` (`Ground Truth`) toggles visibility of the holographic ground-truth overlay in the main viewport without removing the solid meshes from the offscreen sensor depth pass.

- **60 FPS Zero-Allocation Scan Loop & 4-Slider HUD Controls:**
  - Pre-allocate all buffers once at mount: `rgba = new Float32Array(W * H * 4)`, `depthBuf = new Float32Array(W * H)`, `ptBuf = new Float32Array(W * H * 3)`, `colBuf = new Float32Array(W * H * 3)`.
  - HUD controls layout:
    - Mode row (`#si-mode`): `Accuracy test` (`cal`) | `Diorama scan` (`scan`).
    - Sector selector row (`#si-sector`): `FR · St-Étienne` | `FI · Joensuu` | `JP · Toyohashi` | `BE · Leuven` (clicking any sector automatically switches to `scan` mode if in `cal`, activates that sector's diorama, updates the GPS & regime telemetry readout, and triggers an immediate scan).
    - Calibration & Overlay row: `0° plane` | `30° tilt` | `Ground Truth` toggle (`#si-wire-toggle`, `.on` by default) | `Z-Depth Feed` toggle (`#si-pip-toggle`, `.on` by default).
    - Render style row (`#si-style`, scan mode only): `Matte` | `Hologram` (default).
    - Accuracy-test sliders (cal mode): `Target distance` (`#si-dist`, `4.5–12 m`), `Target angle` (`#si-angle`, `±60°`) and a `Wrong depth convention` toggle that feeds Euclidean ray length instead of `D` to show the bent target.
    - 4 Range Sliders:
      - `Drone altitude` (`#si-alt`, `min="1.5" max="55" step="0.5"`, scan mode).
      - `Gimbal pitch` (`#si-pitch`, `min="-90" max="30" step="1"`, scan mode).
      - `Drone heading` (`#si-yaw`, `min="-180" max="180" step="1"`, scan mode).
      - `Scan resolution` (`#si-stride`, `min="0" max="4" step="1"`, indexing `RES_PRESETS`: `160×120` (stride 2), `320×240`, `640×480`, `960×720`, `1280×960`; default `320×240`).
  - Whenever any slider fires `input`, the user switches sectors, or the user flies via `WASD / Q / E`, execute `scan()` immediately at 60 FPS.

- **Custom Volumetric Sensor Frustum Cone & Point Cloud Material:**
  - Build a dedicated `createSensorFrustum(fovDeg, aspect, range)` child object attached to `sensor`:
    - Combines a translucent additive pyramid mesh (`MeshBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })`) with crisp corner ray `LineSegments` and a target reticle rectangle at distance `range` (`5.0 m` in `cal` mode, `16.0 m` in `scan` mode).
  - Upgrade the point cloud material (`THREE.PointsMaterial` with radial soft-disc alpha/color sprite texture) to render circular glowing discs with `size = 0.06 * Math.pow(state.stride, 0.75)`.

- **Floating Viewport `2D Z-Depth Sensor Feed` Monitor:**
  - Append a floating glassmorphic card `.si-depth-pip` inside `root` anchored at **`bottom: 58px; left: 28px;`** (`z-index: 25`, `pointer-events: auto`), styled to match the dark HUD glass aesthetic.
  - Contains:
    - Header bar: `SENSOR // 2D Z-DEPTH PASS` + live GPS/Sector badge (`FR // 45°26'N 04°23'E`) + close button (`#si-pip-close`, `×`).
    - `<canvas id="si-depth-canvas" width="160" height="120">` (rendering a live `ImageData` view of `depthBuf` mapped through a high-contrast technical depth palette + centre crosshair overlay).
    - Footer telemetry bar: `D_min`, `D_max`, `Valid rays`, active resolution (`320×240 @ 1x`), and a horizontal **Elevation / Depth Spectral Colorbar**.

- **Telemetry Contract Preservation (`verify-3d-math` Stage 2):**
  - On mount, always run `calibrate(30)` and `calibrate(0)` at `stride = 1` first so `setRouteMetrics('spatial-imaging', { intrinsics: K, convention: 'OpenGL -Z forward, +Y up', calibration: state.calib[0], calibrationTilt30: state.calib[30], mode: state.mode, sector: state.sector, stride: state.stride })` satisfies every `verify-3d-math` threshold immediately on page load.

## Testing Decisions

- **Philosophy:** Test pure mathematical behavior, sector schema integrity, and sampling invariants at the highest pure-JS seam (`src/math/spatialImagingMath.js`) using `node --test`, plus automated verification via `npm run verify:math`.
- **Primary Seam Under Test (`src/math/spatialImagingMath.js` → `tests/spatialImagingMath.test.js`):**
  1. **4-Sector Geospatial Benchmark Schema (`SCAN_SECTORS`):**
     - Verify `SCAN_SECTORS` defines all 4 keys (`fr`, `fi`, `jp`, `be`) with non-empty `code`, `shortLabel`, `gps`, `regime`, and valid `defaultDronePose` coordinates.
  2. **Pinhole Intrinsics & Round-Trip (`intrinsicsFromFov`, `project`, `backProject`):**
     - Verify `project(backProject(u, v, D, K), K)` reproduces `(u, v, D)` within `1e-12` and OpenGL camera space signs (`-Z` forward, `+Y` up, `+X` right).
  3. **Stride-Aware Back-Projection & Zero-Allocation Buffer Reuse (`backProjectDepthBuffer`, `rgbaReadbackToDepth`):**
     - Verify `rgbaReadbackToDepth` with a pre-allocated `outDepth` buffer produces identical row-flipped depth values without allocating new arrays.
     - Verify `backProjectDepthBuffer` at `stride = 1, 2, 3, 4` scales valid point count as expected (`count(stride) ≈ count(1) / stride²`) while every back-projected point continues to lie on the ground-truth calibration plane (`pointToPlaneRMSE ≤ 1e-4 m` across all strides).
  4. **Stride-Aware Pixel Footprint & Calibration Evaluation (`pixelFootprint`, `evaluateCalibration`):**
     - Verify `pixelFootprint(D, K, tiltDeg, stride)` scales linearly with `stride` and inversely with `cos(tiltDeg)`.
     - Verify `evaluateCalibration` at `0°` and `30°` across strides `1..4` yields `rmse ≤ 1e-4 m` and `errX, errY ≤ 2 * footprint`.
  5. **Depth Stats & Spectral Colormap (`computeDepthStats`, `sampleSpectralColormap`):**
     - Verify `computeDepthStats` ignores `D <= 0` and `D > maxDepth` background clear pixels and accurately reports `{ minDepth, maxDepth, validCount }`.
     - Verify `sampleSpectralColormap(t, out, offset)` clamps `t ∈ [0, 1]` and writes valid normalized RGB floats in `[0, 1]`.
- **Prior Art:** `tests/loader.test.js` (`node --test`) and `scripts/verify-math.mjs`.

## Out of Scope

- Multi-frame SLAM / ICP point-cloud registration or persistent voxel occupancy accumulation across flight frames (Pillar 02 intentionally reconstructs the active single-frame frustum depth buffer in real time so occlusion shadows and frustum geometry remain directly interpretable).
- External point-cloud file formats (`.las`, `.laz`, `.ply`) or photogrammetric texture reconstruction.

## Further Notes

### ✅ Checklist 1: Pre-Build & Code Implementation Verification Gate (For Agent & User Before Shipping Code)

Before marking the code implementation complete, verify every item below:
- [ ] **Automated Math Verification (`npm run verify:math` & `npm test`):** All `P01`, `P02`, and `P03` checks in `verify-math.mjs` and all unit tests in `tests/spatialImagingMath.test.js` pass with `0 failed`.
- [ ] **4-Sector Diorama Selector (`FR`, `FI`, `JP`, `BE`):** Clicking any of the 4 sector pills switches the active holographic diorama, updates the GPS coordinates (`45°26'N 04°23'E`, `62°36'N 29°45'E`, `34°46'N 137°23'E`, `50°52'N 04°42'E`) and geometric regime description, and reconstructs the new 3D point cloud immediately.
- [ ] **60 FPS Zero-Allocation Scan Loop:** `rgba`, `depthBuf`, `ptBuf`, and `colBuf` are pre-allocated once; no `new THREE.Color()` or `new Float32Array()` allocations occur inside `scan()`.
- [ ] **4 Synchronized Sliders + WASD/QE Flight:** `Drone altitude`, `Gimbal pitch`, `Drone heading`, and `Scan resolution` sliders all update the 3D point cloud, 2D Z-Depth monitor, and HUD metrics immediately at 60 FPS, and pressing `Q/E` updates the `Drone altitude` slider readout.
- [ ] **Holographic Ground Truth & Occlusion Shadows:** Each sector diorama renders as glass + `EdgesGeometry` edges (Hologram) or a matte maquette in the main viewport, in both light and dark themes without flicker from coplanar faces, blocks sensor rays as a solid mesh in the offscreen depth pass (creating clear occlusion shadow voids behind obstacles), and can be toggled on/off via the **`Ground Truth`** button on the HUD.
- [ ] **Floating `2D Z-Depth Sensor Feed` Monitor:** Anchored at bottom-left of the viewport, visible by default, updates live with the `FloatType` depth buffer (`D_min`, `D_max`, sector GPS tag, crosshair, colorbar), and toggles cleanly via both the HUD **`Z-Depth Feed`** button and its header `×` button.
- [ ] **Custom Volumetric Frustum Cone & Soft Circular Points:** Replaces the 120m `CameraHelper` with a clean volumetric frustum beam and renders soft circular spectral points (`Cyan → Electric Blue → Stella Indigo → Magenta → Gold`).

---

### 🎨 Checklist 2: Blender Modeling, Outliner Layer Hierarchy & `.glb` Export Checklist

When you model the 4 custom **Geospatial Dioramas** and **Drone** in Blender, follow this exact layer structure and naming convention so Three.js automatically separates layers, assigns hologram shader palettes, builds 3D bounding callouts, and aligns pivots with zero manual offset tweaking:

#### A. Blender Outliner Hierarchy & Layer Naming Convention (Crucial for Auto-Layout)

> [!IMPORTANT]
> **Blender Collection vs. Empty Parent Caveat:** By default, Blender's glTF exporter does **not** export Blender Collections as `THREE.Group` nodes unless meshes are parented to an **Empty (`Add → Empty → Plain Axes`)**. Always use an **Empty at `(0, 0, 0)`** as the root parent for each sector and export one file per sector (`sector_fr.glb`, `sector_fi.glb`, `sector_jp.glb`, `sector_be.glb`). The sector scripts in `tools/blender/` and `export_spatial_glb.py` do this.

Use this exact Outliner tree structure inside Blender:

```text
Scene Collection
├── Sector_FR  (Empty at 0, 0, 0; exported as public/models/spatial/sector_fr.glb)
│   ├── Plinth_FR            (72m × 72m sliced rim below Y = 0)
│   ├── Terrain_FR, Terrain_FR_Track, Terrain_FR_Terrils, Terrain_FR_Trees
│   ├── Struct_FR_Blocks     (courtyard blocks)
│   ├── Landmark_FR_Platine, Landmark_FR_Manufacture, Landmark_FR_Cathedral
│   ├── Util_FR_Observatoire, Util_FR_Headframe, Util_FR_Catenary
│   ├── Anim_FR_Tram, Anim_FR_TramA
│   └── Callout_LA_PLATINE   (3D telemetry bounding box)
│
├── Sector_FI  (exported as sector_fi.glb)
│   ├── Plinth_FI
│   ├── Terrain_FI_Hills, Terrain_FI_Forest, Terrain_FI_Road
│   ├── Water_FI_Channel
│   ├── Struct_FI_Campus
│   ├── Landmark_FI_CityHall, Landmark_FI_Church
│   ├── Util_FI_Bridge
│   ├── Anim_FI_Truck, Anim_FI_Trailer, Anim_FI_Car, Anim_FI_Boat
│   └── Callout_ARCH_BRIDGE
│
├── Sector_JP  (exported as sector_jp.glb)
│   ├── Plinth_JP
│   ├── Terrain_JP, Terrain_JP_Trees
│   ├── Water_JP_Toyo
│   ├── Struct_JP_Towers, Struct_JP_Street
│   ├── Landmark_JP_Castle, Landmark_JP_Station
│   ├── Util_JP_Viaduct, Util_JP_Silos
│   ├── Anim_JP_TrainA, Anim_JP_TrainB, Anim_JP_StreetcarA, Anim_JP_StreetcarB
│   └── Callout_VIADUCT_01
│
└── Sector_BE  (exported as sector_be.glb)
    ├── Plinth_BE
    ├── Terrain_BE_Plaza, Terrain_BE_Trees
    ├── Water_BE_Dijle
    ├── Struct_BE_Gables, Struct_BE_Square
    ├── Landmark_BE_TownHall, Landmark_BE_Church, Landmark_BE_Belfry
    ├── Util_BE_Bridges
    ├── Anim_BE_Bus, Anim_BE_Van, Anim_BE_Boat
    └── Callout_BELFRY_SPIRE
```

#### B. Automatic Layer Prefix → Three.js Shader & Depth-Pass Mapping Table

The route reads each mesh's **object name prefix** (or **material name prefix**) in `spatial/dioramas.js` and `spatial/hologram.js`. Edge colors are `dark / light` theme values from `STYLES`:

| Prefix | Role in scene | Edge color (dark / light) | Crease angle | Scanned by drone Z-depth pass? | Special behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Plinth_*`** | Sliced base skirt, collar, corner brackets and rim ticks below `Y = 0` | `#2b5b84` / `#94a0b3` | `22°` | **No** (so rays measure terrain and buildings only) | Not an occluder and casts no shadow |
| **`Terrain_*`** | Ground, hills, roads, trees, spoil heaps | `#2b8fb0` / `#8b97a8` (faint) | `18°` | **Yes** | Contour lines on the glass |
| **`Water_*`** | River, channel | `#1bd7ff` / `#3f7d99` | `22°` | **Yes** | Casts no shadow |
| **`Struct_*`** | Buildings, courtyard blocks, gables | `#38d6ff` / `#68758f` | `22°` | **Yes** (primary occluder) | Floor lines on the glass |
| **`Landmark_*`** | Hero buildings (hall, cathedral, castle, belfry) | `#826df6` / `#37406b` (deeper ink) | `22°` | **Yes** | Floor lines on the glass |
| **`Util_*`** | Towers, viaducts, silos, bridges, headframes, catenary | `#826df6` / `#59648a` | `22°` | **Yes** | Shares the landmark material in matte style |
| **`Anim_*`** | Looping vehicles (trams, trains, cars, boats) | `#ffb84d` / `#c2660a` | `22°` (`35°` thinned on light) | **Yes** | Box-clipped at the plinth, animated by `AnimationMixer`, not part of the flight collision |
| **`Callout_<TAG>`** | Marker meshes for key structures (e.g. `Callout_VIADUCT_01`) | none | none | **No** | Hidden at load; kept in the file as annotations |

#### C. Coordinate System, Datum Plane & Auto-Alignment Rules
- [ ] **World Center `(0, 0, 0)` & Datum `Y = 0` (`Z = 0` in Blender):**
  - Every sector is centered at `(0, 0, 0)` with a terrain footprint of **`71.2m × 71.2m`** (`X, Z ∈ [-35.6, +35.6]`). The plinth reaches `±36.6 m`, and the viewport clip planes sit at `±35.7 m`.
  - The ground datum (`Terrain_*` base level) is at **`0.0m`**; the `Plinth_*` skirt extends down to about **`-2.5m`**.
  - **Apply All Transforms** on every mesh before exporting so all objects share `Location = (0, 0, 0)`, `Rotation = (0, 0, 0)`, `Scale = (1, 1, 1)`. `export_spatial_glb.py` validates the unit scale and pivots.
- [ ] **No UV Unwrapping or Image Textures Required:**
  - Zero UV unwrap and zero image textures. Static meshes that share a layer prefix are merged per sector.
- [ ] **No coplanar overlaps:** Faces of different parts must not face the same way in one plane, or they z-fight in the hologram. `Sector.finish` runs `resolve_coplanar` before `separate_skins` for every non-terrain, non-water part.

#### D. 4-Sector Architectural & Geometric Prompts
- [ ] **1. `Sector_FR` — Saint-Étienne, France (`45°26'N 04°23'E`):**
  - *Signature Silhouette:* the *La Platine* truss hall, the observatory tower, the Manufacture, the cathedral, mine headframes, spoil heaps and courtyard blocks (`Struct_FR_Blocks`), with a tram line under a catenary.
  - *What it proves:* Sharp interior courtyard occlusion shadows and truss roof reconstruction.
- [ ] **2. `Sector_FI` — Joensuu, Finland (`62°36'N 29°45'E`):**
  - *Signature Silhouette:* Undulating lakeland hills (`Terrain_FI_Hills`) split by a water channel (`Water_FI_Channel`) with an arched bridge (`Util_FI_Bridge`), forest, a stepped campus (`Struct_FI_Campus`), the city hall and a church.
  - *What it proves:* Smooth `FloatType` depth reconstruction across curved organic topography without 8-bit staircase artifacts.
- [ ] **3. `Sector_JP` — Toyohashi, Japan (`34°46'N 137°23'E`):**
  - *Signature Silhouette:* A cluster of tall towers (`Struct_JP_Towers`), an elevated railway viaduct (`Util_JP_Viaduct`), the castle, the station, cylindrical silos (`Util_JP_Silos`) and the river (`Water_JP_Toyo`).
  - *What it proves:* Severe vertical step discontinuities, cylindrical surface curvature, and multi-level viaduct underpass occlusion zones.
- [ ] **4. `Sector_BE` — Leuven, Belgium (`50°52'N 04°42'E`):**
  - *Signature Silhouette:* A square (`Terrain_BE_Plaza`, `Struct_BE_Square`) framed by pitched-roof houses and stepped gables (`Struct_BE_Gables`), the town hall, a church, the belfry spire (`Landmark_BE_Belfry`) and the Dijle with bridges.
  - *What it proves:* Oblique roof plane reconstruction and spatial resolution (`stride`) sensitivity along stepped gable ridges.
- [ ] **Polycount Target:** at most `35,000` triangles per sector (the build script enforces this). Built: FR `25,432`, FI `27,250`, BE `30,088`, JP `31,394`, each `~250–285 KB` as Draco `.glb` with no textures. The drone is `37,340` triangles (`~215 KB`, Draco position bits `14` against `16` for sectors).

#### E. Drone Hierarchy & Pivot Guidelines (`public/models/spatial/drone.glb`)
- [ ] **Scale & Orientation:** Wingspan around **`0.8m – 1.2m`**, centered at `(0, 0, 0)`, facing **`-Z` (Forward in Three.js / `-Y` in Blender)** with **`+Y` (Up in Three.js / `+Z` in Blender)**.
- [ ] **Exact Outliner Hierarchy & Pivot Rules (For Automatic Gimbal & Rotor Animation):**
  ```text
  Drone_Root (Empty or Root Mesh at 0, 0, 0)
  ├── Drone_Body       (Main chassis & landing gear; Apply All Transforms)
  ├── Rotor_FL         (Front-Left propeller; Pivot origin MUST be at motor shaft center!)
  ├── Rotor_FR         (Front-Right propeller; Pivot origin at motor shaft center)
  ├── Rotor_RL         (Rear-Left propeller; Pivot origin at motor shaft center)
  ├── Rotor_RR         (Rear-Right propeller; Pivot origin at motor shaft center)
  └── Gimbal_Yaw       (Gimbal mount bracket; Pivot origin at vertical yaw rotation axis)
      └── Gimbal_Pitch (Camera lens pod; Pivot origin at horizontal pitch tilt axis — sensor & frustum attach here!)
  ```
  > [!WARNING]
  > Do **NOT** reset origin to `(0, 0, 0)` on `Rotor_*`, `Gimbal_Yaw`, or `Gimbal_Pitch`! Use `Object → Set Origin → Origin to Geometry` (or place the origin at each hinge/shaft axis) so rotating `Rotor_*.rotation.y`, `Gimbal_Yaw.rotation.y`, and `Gimbal_Pitch.rotation.x` in Three.js spins them around their own physical shafts!
- [ ] **Export Settings (Blender → `glTF 2.0 (.glb)`):**
  - `Transform → +Y Up`: **ON**.
  - `Data → Mesh → Apply Modifiers`: **ON**, `Normals`: **ON**.
  - `Compression → Draco`: **ON**.
