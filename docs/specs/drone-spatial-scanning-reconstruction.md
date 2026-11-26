# Specification: Real-Time Drone Spatial Scanning, 4-Sector Holographic Dioramas & 3D Point-Cloud Reconstruction (Pillar 02 — Spatial Imaging)

## Problem Statement

In the current Pillar 02 (`Drone Spatial Scanning & Reconstruction`) scaffold, the core mathematical pipeline — rendering linear optical-axis depth (`D = -z_view`) into a `THREE.FloatType` render target and back-projecting pixels via pinhole camera intrinsics into OpenGL camera space (`-Z` forward, `+Y` up) and world space — is functional, but several visual, interactive, and performance limitations prevent the scene from reading as a high-precision computational imaging laboratory:

1. **Opaque Ground Truth Obscures Reconstructed Points & Occlusion Shadows:** The urban scan environment currently consists of 45 random opaque grey `BoxGeometry` meshes. Because the boxes are opaque, they visually fight with or hide the reconstructed 3D point cloud sitting on their surfaces, and viewers cannot clearly contrast the true underlying geometry against the **occlusion shadow zones** (areas behind stepped obstacles where sensor rays cannot reach).
2. **Single Generic Box Grid Instead of Diverse Geometric Regimes:** Testing a depth reconstruction pipeline on identical flat-topped boxes fails to showcase how linear `FloatType` optical-axis depth handles diverse real-world 3D geometries (such as continuous rolling terrain relief, oblique pitched roofs, courtyard canyons, and multi-level viaduct underpasses).
3. **Throttled 4 Hz Update Rate & Missing Interactive Sliders:** In scan mode, reconstruction is throttled to `4 Hz` (`scanTimer > 0.25s`), and the loop allocates a new `THREE.Color()` object for every point. Furthermore, the HUD only provides sliders for **Gimbal pitch** and **Gimbal yaw**; changing drone altitude requires keyboard input (`Q/E`), and there is no **Scan Resolution / Stride** slider to demonstrate in real time at 60 FPS how sensor ray density governs point count, lateral sampling footprint (`footprint`), and reconstructed span accuracy (`ΔX × ΔY`) versus planarity (`point-to-plane RMSE`).
4. **Unwieldy Default `CameraHelper` & Hidden 2D Z-Depth Buffer:** The sensor FOV visualization uses `THREE.CameraHelper(sensor)` extending all the way to `far = 120 m`, shooting four 120-meter lines across the scene. Meanwhile, the synthetic 2D `FloatType` depth image acquired by the drone's virtual camera exists only in offscreen GPU memory and is never shown to the evaluator.
5. **Placeholder Procedural Geometry vs. High-Tech Spatial Hologram Aesthetic:** The scene lacks the Palantir / Terra-Synapse LiDAR workstation aesthetic (isometric diorama plinth with coordinate axis markings, X-ray holographic wireframe ground truth, volumetric scanning frustum cone, glowing circular spectral point cloud shader, and a clean drop-in asset pipeline for custom Blender `.glb` diorama and drone models).

## Solution

Upgrade Pillar 02 into a **60 FPS Real-Time Spatial Scanning & LiDAR Hologram Laboratory** featuring a **4-Sector Geospatial Diorama Benchmark** (rendered as Holographic X-Ray Wireframes with full support for custom zero-texture Blender `.glb` models), a **4-Slider Real-Time HUD Control Suite**, a **Floating Viewport 2D Z-Depth Sensor Monitor**, and **Stride-Aware Geometric Calibration Telemetry**:

1. **4-Sector Geospatial Diorama Benchmarks + Hologram X-Ray Wireframe + `4.0m × 3.0m` Calibration Plane:**
   - Retain the canonical **`4.0m × 3.0m` Calibration Plane** at `5.0m` (`0°` fronto-parallel and `30°` yaw tilt) to maintain 100% compatibility with automated `verify-3d-math` assertions.
   - Replace the 45 random opaque boxes with a **4-Sector Geospatial Diorama Selector** (`#si-sector`) inspired by the four sector cities, where each diorama sits on an **Isometric Sliced Plinth** and tests a distinct **3D Geometric Scanning Regime**:
     1. **`FR // ST-ÉTIENNE` (`45°26'N 04°23'E` — Urban Truss Canopy & Courtyard Canyons):** Inspired by *Cité du Design* (*La Platine* long modular truss hall + *Tour Observatoire* observation tower + perimeter courtyard blocks). Tests **enclosed courtyard occlusion shadows** and long horizontal roof spans.
     2. **`FI // JOENSUU` (`62°36'N 29°45'E` — Nordic Lakeland Relief & Photonics Campus):** Rolling continuous terrain contours, river/lake channel with an arched bridge, and stepped campus pavilions. Tests **continuous curved surface smoothness** (proving `FloatType` depth eliminates 8-bit quantization staircases on gentle hills).
     3. **`JP // TOYOHASHI` (`34°46'N 137°23'E` — High-Density Towers, Viaduct & Cylindrical Silos):** Compact vertical high-rise towers, an elevated Shinkansen/monorail viaduct, and cylindrical industrial tanks. Tests **extreme vertical depth discontinuities**, curved cylinder curvature, and multi-layer underpass occlusions.
     4. **`BE // LEUVEN` (`50°52'N 04°42'E` — Stepped Gables Plaza & Library Belfry Spire):** Historic central square framed by oblique pitched roofs, stepped gable facades, and a tall central clock-tower spire. Tests **oblique planar roof reconstruction** and fine spatial sampling (`stride`) along stepped ridge lines.
   - Render all ground-truth diorama meshes using a **Dual-Pass Hologram Representation**:
     - During the offscreen **Sensor Z-Depth Pass**, ground-truth meshes render as solid depth occluders (`depthMaterial`) so foreground structures physically block rays from reaching background surfaces.
     - During the main **Viewport Render Pass**, ground-truth meshes render as a **Subtle Dark X-Ray Core** (`transparent: true`, low opacity, `depthWrite: false`) overlaid with crisp **Glowing Architectural Wireframe Edges (`EdgesGeometry`)** and 3D telemetry bounding markers.
     - Provide a **`Ground Truth`** toggle button on the HUD so evaluators can toggle the holographic reference geometry on/off at will to inspect the isolated point cloud and its occlusion voids.

2. **60 FPS Real-Time Reconstruction with 4 Synchronized HUD Sliders & WASD Flight:**
   - Equip the HUD with four continuous sliders:
     1. **`Drone Altitude`** (`1.5 m` to `28.0 m`, synced bi-directionally with `Q / E` keys and mode presets).
     2. **`Gimbal Pitch`** (`-90°` nadir to `+30°`).
     3. **`Gimbal Yaw`** (`-180°` to `+180°`).
     4. **`Scan Resolution / Stride`** (`stride = 1` full `320 × 240` = `76,800` rays down to `stride = 4`, defaulting to `stride = 1` on mount).
   - Eliminate per-point object allocations in `scan()` by writing RGB values directly via a zero-allocation inline spectral colormap LUT (`Deep Cyan #1bd7ff → Electric Blue #4d8dff → Stella Indigo #826df6 → Magenta #d45bff → Amber Gold #ffb84d`) and passing `stride` into `backProjectDepthBuffer(...)`.
   - Trigger `scan()` immediately on any slider `input` event, sector switch, or active flight frame so the 3D point cloud, 2D Z-Depth monitor, and HUD metrics update smoothly at **60 FPS**.

3. **Stride-Aware Calibration Evaluation (`RMSE` vs. `ΔX × ΔY` Sampling Footprint):**
   - Extend `pixelFootprint(D, K, tiltDeg, stride = 1)` in the pure math module so that effective lateral sample spacing scales linearly with `stride`:
     $$\text{footprint}(D, K, \theta, s) = \frac{D \cdot s}{f_x \cdot \max(\cos\theta, 10^{-6})}$$
   - When the user drags the **Scan Resolution / Stride** slider in Calibration or Scan mode, update the live point count (`pts`), effective pixel footprint (`m`), **point-to-plane RMSE** (which remains `< 1e-4 m` across all strides due to 32-bit `FloatType` depth), and reconstructed spans **$\Delta X$ (truth `4.0 m`)** and **$\Delta Y$ (truth `3.0 m`)** on the HUD table in real time.

4. **Volumetric Laser Frustum Cone & Glowing Circular Spectral Point Cloud Shader:**
   - Replace the 120-meter `THREE.CameraHelper` with a custom **Volumetric Sensor Frustum Cone** attached to the drone's `sensor` camera node, truncated to a clean visual range (`5.0 m` in Calibration mode, `16.0 m` in Scan mode) with glowing cyan/violet corner rays, a subtle translucent additive frustum volume, and a sensor target reticle frame.
   - Render the reconstructed point cloud using a soft circular glowing point sprite/shader with dynamic point size scaling (`baseSize * Math.pow(stride, 0.75)`) so sparse scans remain visually legible while dense `stride = 1` scans resolve sharp architectural edges.

5. **Floating Viewport `2D Z-Depth Sensor Feed` Workstation Monitor:**
   - Mount a floating glassmorphic **`2D Z-Depth Sensor Feed`** monitor at the **bottom-left of the viewport** (opposite the right-hand `.hud-shell` panel, leaving the central 3D diorama unobstructed).
   - Visible by default on route mount, with both a **`Z-Depth Feed`** toggle button in the HUD controls and a quick-close (`×`) button on the monitor header.
   - Renders the live `320 × 240` `FloatType` depth buffer onto a 2D `<canvas>` mapped with a normalized technical depth palette (near → far) plus a sensor crosshair reticle, active sector GPS badge (`FR // 45°26'N 04°23'E`, etc.), live `D_min / D_max` range readout, active resolution (`320×240 @ 1x`), and an elevation/depth colorbar legend.

6. **Zero-Texture Blender `.glb` Asset Pipeline for Custom 4-Sector Dioramas & Drone:**
   - Support drop-in replacement of the built-in procedural dioramas and drone with user-authored Blender `.glb` files placed in `public/models/spatial/` (either 4 individual files `public/models/spatial/sector_fr.glb`, `sector_fi.glb`, `sector_jp.glb`, `sector_be.glb`, or a single combined `public/models/spatial/spatial_diorama.glb` containing named Empty groups `Sector_FR`, `Sector_FI`, `Sector_JP`, `Sector_BE`, plus `public/models/spatial/drone.glb`) without requiring UV unwrapping or image textures.
   - Automatically traverse imported diorama meshes to generate both the solid depth-pass collider and the viewport X-ray hologram + `EdgesGeometry` wireframe layers, and automatically bind named drone hierarchy nodes (`Gimbal_Yaw`, `Gimbal_Pitch`, `Rotor_*`) if present.

7. **High-Density Miniature Maquette & Dynamic `Anim_*` Vehicles with 4-Plane Box Clipping:**
   - Upgrade each `36m × 36m` sector diorama from sparse oversized blocks into a dense miniature urban/topographic maquette (3–4× building density, street corridors, secondary cranes/trees/containers) for richer multi-level depth maps and point-cloud relief.
   - Support looping Blender keyframe animations (`Anim_*` prefix, e.g., `Anim_JP_Train`, `Anim_FI_Boat`, `Anim_FR_Tram`, `Anim_BE_Traffic`) exported into `.glb` and driven by `THREE.AnimationMixer` in Three.js.
   - Apply **4-Plane Diorama Box Clipping** (`x ∈ [-17.8, +17.8]`, `z ∈ [-17.8, +17.8]`) to both viewport materials and `depthMaterial` for `Anim_*` objects so vehicles slice cleanly at the plinth boundary and loop seamlessly from the opposite edge without protruding into empty space, while live depth scans capture moving vehicles in real time.

## User Stories

1. As a portfolio evaluator opening Pillar 02 (`/spatial-imaging`), I want to see a high-tech Palantir-style spatial scanning laboratory with an architectural diorama rendered in X-ray holographic wireframe, a hovering drone projecting a volumetric FOV frustum beam, a glowing spectral 3D point cloud, and a live 2D Z-Depth monitor in the bottom-left corner, so that the pipeline from virtual 2D depth sensor to 3D metric reconstruction is immediately clear and visually compelling.
2. As an evaluator clicking through the 4 **`Scan Sector`** buttons (**`FR St-Étienne`**, **`FI Joensuu`**, **`JP Toyohashi`**, **`BE Leuven`**), I want the diorama plinth to switch smoothly between four distinct architectural/topographic benchmarks with authentic GPS telemetry coordinates and tailored geometric challenges (courtyard trusses, rolling lakeland hills, vertical towers/viaducts, and oblique stepped gables), so that I can see how the reconstruction algorithm performs across different spatial topologies.
3. As an evaluator dragging any of the 4 HUD sliders (**Drone Altitude**, **Gimbal Pitch**, **Gimbal Yaw**, **Scan Resolution / Stride**), I want the drone's pose, frustum beam, 2D Z-Depth monitor, and 3D back-projected point cloud to update continuously at 60 FPS without stutter, so that I can interactively probe how camera extrinsics and ray density affect 3D reconstruction.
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
  - Build four distinct procedural **Stepped Architectural & Topographic Dioramas on an Isometric Sliced Plinth (`36m × 36m`)** as the immediate built-in defaults for `fr`, `fi`, `jp`, and `be`:
    - **`fr` (Saint-Étienne):** Long triangular-truss hall (*La Platine*), tall cylindrical/lattice observation tower (*Tour Observatoire*), and perimeter courtyard blocks creating sharp interior courtyard shadows.
    - **`fi` (Joensuu):** Smooth multi-wave elevated terrain hill mesh, sunken lake/river channel, arched bridge, and low-stepped photonics laboratory pavilions.
    - **`jp` (Toyohashi):** Cluster of tall stepped high-rise towers, elevated dual-track viaduct bridge crossing the diorama, and cylindrical storage tank farm.
    - **`be` (Leuven):** Central market plaza surrounded by pitched-roof houses with stepped gable facades (`Planes` tilted at `35°–50°`) and a tall central Library Belfry clock tower with spire.
  - Expose an optional non-blocking `GLTFLoader` hook that checks for user-authored Blender models (`/models/spatial_diorama.glb` containing child groups `Sector_FR`, `Sector_FI`, `Sector_JP`, `Sector_BE`, or per-sector `/models/sector_fr.glb`, `/models/sector_fi.glb`, `/models/sector_jp.glb`, `/models/sector_be.glb`) and seamlessly swaps them into the corresponding sector slot when available.
  - Implement a reusable `applyHologramGroundTruth(sectorGroup)` helper that processes any procedural or `.glb`-loaded sector group:
    - **Solid Occluder Meshes:** Kept in the group for the depth pass (`scene.overrideMaterial = dMat`), assigned a dark translucent X-ray material (`color: 0x162238`, `transparent: true`, `opacity: 0.28`, `depthWrite: false`, `polygonOffset: true`) during the normal viewport pass.
    - **Glowing Wireframe Overlay (`EdgesGeometry`):** Extracted automatically for every mesh (`thresholdAngle = 22°`), rendered with `LineSegments` (`LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.68 })` for structures, `0x826df6` for utilities/towers, `0x2b5b84` for terrain base).
    - **Depth Pass Exclusion:** Wireframe `LineSegments`, bounding callout boxes, the plinth coordinate frame, inactive sectors, the point cloud, the drone, and the frustum cone are excluded from the offscreen `rt` depth render so only the active sector's true solid surfaces write optical-axis depth `D = -mv.z`.
    - **Wireframe Toggle:** Clicking `#si-wire-toggle` (`Ground Truth`) toggles visibility of the holographic ground-truth overlay in the main viewport without removing the solid meshes from the offscreen sensor depth pass.

- **60 FPS Zero-Allocation Scan Loop & 4-Slider HUD Controls:**
  - Pre-allocate all buffers once at mount: `rgba = new Float32Array(W * H * 4)`, `depthBuf = new Float32Array(W * H)`, `ptBuf = new Float32Array(W * H * 3)`, `colBuf = new Float32Array(W * H * 3)`.
  - HUD controls layout:
    - Mode row (`#si-mode`): `Calibration plane` (`cal`) | `Geospatial scan` (`scan`).
    - Sector selector row (`#si-sector`): `FR · St-Étienne` | `FI · Joensuu` | `JP · Toyohashi` | `BE · Leuven` (clicking any sector automatically switches to `scan` mode if in `cal`, activates that sector's diorama, updates the GPS & regime telemetry readout, and triggers an immediate scan).
    - Calibration & Overlay row: `0° plane` | `30° tilt` | `Ground Truth` toggle (`#si-wire-toggle`, `.on` by default) | `Z-Depth Feed` toggle (`#si-pip-toggle`, `.on` by default).
    - 4 Range Sliders:
      - `Drone altitude` (`#si-alt`, `min="1.5" max="28" step="0.5"`, default `1.5 m` in `cal`, `15.0 m` in `scan`).
      - `Gimbal pitch` (`#si-pitch`, `min="-90" max="30" step="1"`).
      - `Gimbal yaw` (`#si-yaw`, `min="-180" max="180" step="1"`).
      - `Scan resolution` (`#si-stride`, `min="1" max="4" step="1"`, with output readout `320×240 (1x)`, `160×120 (2x)`, `107×80 (3x)`, `80×60 (4x)`).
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
- **Prior Art:** `tests/loader.test.js` (`node --test`) and `.agents/skills/verify-3d-math/scripts/verify-math.mjs`.

## Out of Scope

- Multi-frame SLAM / ICP point-cloud registration or persistent voxel occupancy accumulation across flight frames (Pillar 02 intentionally reconstructs the active single-frame frustum depth buffer in real time so occlusion shadows and frustum geometry remain directly interpretable).
- External point-cloud file formats (`.las`, `.laz`, `.ply`) or photogrammetric texture reconstruction.

## Further Notes

### ✅ Checklist 1: Pre-Build & Code Implementation Verification Gate (For Agent & User Before Shipping Code)

Before marking the code implementation complete, verify every item below:
- [ ] **Automated Math Verification (`npm run verify:math` & `npm test`):** All `P01`, `P02`, and `P03` checks in `verify-math.mjs` and all unit tests in `tests/spatialImagingMath.test.js` pass with `0 failed`.
- [ ] **4-Sector Diorama Selector (`FR`, `FI`, `JP`, `BE`):** Clicking any of the 4 sector pills switches the active holographic diorama, updates the GPS coordinates (`45°26'N 04°23'E`, `62°36'N 29°45'E`, `34°46'N 137°23'E`, `50°52'N 04°42'E`) and geometric regime description, and reconstructs the new 3D point cloud immediately.
- [ ] **60 FPS Zero-Allocation Scan Loop:** `rgba`, `depthBuf`, `ptBuf`, and `colBuf` are pre-allocated once; no `new THREE.Color()` or `new Float32Array()` allocations occur inside `scan()`.
- [ ] **4 Synchronized Sliders + WASD/QE Flight:** `Drone altitude`, `Gimbal pitch`, `Gimbal yaw`, and `Scan resolution` sliders all update the 3D point cloud, 2D Z-Depth monitor, and HUD metrics immediately at 60 FPS, and pressing `Q/E` updates the `Drone altitude` slider readout.
- [ ] **Holographic Ground Truth & Occlusion Shadows:** Each sector diorama renders as a dark X-ray core + glowing `EdgesGeometry` wireframe in the main viewport, blocks sensor rays as a solid mesh in the offscreen depth pass (creating clear occlusion shadow voids behind obstacles), and can be toggled on/off via the **`Ground Truth`** button on the HUD.
- [ ] **Floating `2D Z-Depth Sensor Feed` Monitor:** Anchored at bottom-left of the viewport, visible by default, updates live with the `FloatType` depth buffer (`D_min`, `D_max`, sector GPS tag, crosshair, colorbar), and toggles cleanly via both the HUD **`Z-Depth Feed`** button and its header `×` button.
- [ ] **Custom Volumetric Frustum Cone & Soft Circular Points:** Replaces the 120m `CameraHelper` with a clean volumetric frustum beam and renders soft circular spectral points (`Cyan → Electric Blue → Stella Indigo → Magenta → Gold`).

---

### 🎨 Checklist 2: Blender Modeling, Outliner Layer Hierarchy & `.glb` Export Checklist

When you model the 4 custom **Geospatial Dioramas** and **Drone** in Blender, follow this exact layer structure and naming convention so Three.js automatically separates layers, assigns hologram shader palettes, builds 3D bounding callouts, and aligns pivots with zero manual offset tweaking:

#### A. Blender Outliner Hierarchy & Layer Naming Convention (Crucial for Auto-Layout)

> [!IMPORTANT]
> **Blender Collection vs. Empty Parent Caveat:** By default, Blender's glTF exporter does **not** export Blender Collections as `THREE.Group` nodes unless meshes are parented to an **Empty (`Add → Empty → Plain Axes`)**. Always use an **Empty at `(0, 0, 0)`** as the root parent for each sector (or export 4 separate files `sector_fr.glb`, `sector_fi.glb`, `sector_jp.glb`, `sector_be.glb`).

Use this exact Outliner tree structure inside Blender:

```text
Scene Collection
├── Sector_FR  (Empty Plain Axes at 0, 0, 0 — or exported as public/models/sector_fr.glb)
│   ├── Plinth_FR          (36m × 36m sliced diorama rim/base skirt below Y = 0)
│   ├── Terrain_FR         (Ground surface / plaza pavement / topography around Y = 0)
│   ├── Water_FR           (Optional canal / river / basin surface)
│   ├── Struct_FR_Main     (Merged standard buildings / courtyard blocks)
│   ├── Landmark_FR_Platine (Signature architectural landmark / truss hall)
│   ├── Util_FR_Tower      (Observation tower / crane / industrial silos / viaduct)
│   └── Callout_FR_LaPlatine (Optional mesh or Empty marking a 3D Telemetry Bounding Box)
│
├── Sector_FI  (Empty Plain Axes at 0, 0, 0 — or exported as public/models/sector_fi.glb)
│   ├── Plinth_FI
│   ├── Terrain_FI_Hills   (Smooth undulating lakeland hills)
│   ├── Water_FI_Channel
│   ├── Struct_FI_Campus
│   └── Util_FI_Bridge
│
├── Sector_JP  (Empty Plain Axes at 0, 0, 0 — or exported as public/models/sector_jp.glb)
│   ├── Plinth_JP
│   ├── Terrain_JP
│   ├── Struct_JP_Towers
│   ├── Util_JP_Viaduct    (Elevated Shinkansen railway bridge)
│   └── Util_JP_Silos      (Cylindrical storage tanks)
│
└── Sector_BE  (Empty Plain Axes at 0, 0, 0 — or exported as public/models/sector_be.glb)
    ├── Plinth_BE
    ├── Terrain_BE_Plaza
    ├── Struct_BE_Gables   (Pitched-roof stepped gable houses)
    └── Landmark_BE_Belfry (Library clock tower & spire)
```

#### B. Automatic Layer Prefix → Three.js Shader & Depth-Pass Mapping Table

The code inspects each mesh's **Object Name Prefix** (or **Material Name Prefix**) and automatically applies the following layout, shader color, and depth-sensor rules:

| Layer Prefix (Object or Material) | Role in Scene | Hologram Wireframe Color | X-Ray Core Opacity | Scanned by Drone Z-Depth Pass? | Special Auto-Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Plinth_*`** (or `Mat_Plinth`) | Sliced diorama border box / geological cross-section skirt (`Y <= 0`) | Muted Slate Blue (`#1e3a56`, opacity `0.45`) | `0.40` (Dark matte base) | **No** (Excluded from sensor depth pass so rays only measure terrain & buildings) | Automatically draws coordinate tick marks & GPS plaque along the outer plinth rim |
| **`Terrain_*`** (or `Mat_Terrain`) | Ground topography, hills, roads, courtyard floor (`Y >= 0`) | Deep Technical Cyan (`#2b6cb0`, opacity `0.50`) | `0.24` | **Yes** (`D = -mv.z` solid collider) | Uses `EdgesGeometry(geo, 12°)` to capture gentle terrain contour lines |
| **`Water_*`** (or `Mat_Water`) | River channel, lake, harbour basin | Deep Indigo Cyan (`#1a4971`, opacity `0.35`) | `0.15` | **Yes** (Flat datum plane) | Subtle grid-line surface aesthetic |
| **`Struct_*`** (or `Mat_Structure`) | Primary buildings, courtyard blocks, pitched-roof houses | Bright Hologram Cyan (`#38d6ff`, opacity `0.72`) | `0.28` | **Yes** (Primary occlusion caster) | Uses `EdgesGeometry(geo, 22°)` for crisp architectural corners without flat-wall diagonals |
| **`Util_*`** / **`Landmark_*`** (or `Mat_Utility`) | Hero landmarks, towers, viaduct bridges, cylindrical tanks, spires | Stella Electric Violet (`#826df6`, opacity `0.85`) | `0.32` | **Yes** (High-priority occlusion caster) | Highlighted with primary accent glow so signature landmarks stand out immediately |
| **`Callout_<TAG>`** | Optional Empty or helper box placed over a key structure (e.g., `Callout_VIADUCT_01`) | Amber/Cyan Dashed Bounding Box (`#ffb84d`) | `0.0` (Wireframe box only) | **No** (UI annotation only) | Code computes the object's bounding box and renders a Palantir-style 3D wireframe bounding cage + floating telemetry label `<TAG>` |

#### C. Coordinate System, Datum Plane & Auto-Alignment Rules
- [ ] **World Center `(0, 0, 0)` & Datum `Y = 0` (`Z = 0` in Blender):**
  - Every sector must be centered at `(0, 0, 0)` with a horizontal footprint of **`36m × 36m`** (`X ∈ [-18, +18]`, `Z ∈ [-18, +18]`).
  - The ground datum plane (`Terrain_*` base level) sits at **`0.0m` height**, the `Plinth_*` skirt extends downward from **`0.0m` to `-2.0m`**, and structures/hills rise upward from **`0.0m` to `+16.0m`**.
  - **Apply All Transforms (`Ctrl + A → All Transforms`)** on every mesh before exporting so all objects share `Location = (0, 0, 0)`, `Rotation = (0, 0, 0)`, `Scale = (1, 1, 1)`.
- [ ] **No UV Unwrapping or Image Textures Required:**
  - Zero UV unwrap and zero `.png`/`.ktx2` textures are needed. Merge static meshes that share the same layer prefix within a sector (e.g., merge all standard courtyard buildings in France into one `Struct_FR_Buildings` mesh) so each sector renders in **4–6 draw calls total**.

#### D. 4-Sector Architectural & Geometric Prompts
- [ ] **1. `Sector_FR` — Saint-Étienne, France (`45°26'N 04°23'E`):**
  - *Signature Silhouette:* Long modular triangular-truss hall (`Landmark_FR_Platine`) + tall slender observation tower (`Util_FR_Observatoire`, `~15m` high) + surrounding courtyard perimeter blocks (`Struct_FR_Blocks`, `4m–7m` high).
  - *What it proves:* Sharp interior courtyard occlusion shadows and truss roof reconstruction.
- [ ] **2. `Sector_FI` — Joensuu, Finland (`62°36'N 29°45'E`):**
  - *Signature Silhouette:* Smooth undulating lakeland hill terrain (`Terrain_FI_Hills`, `0m–6m` elevation waves) split by a water channel (`Water_FI_Lake`) with an arched bridge (`Util_FI_Bridge`) + modern stepped UEF photonics pavilion blocks (`Struct_FI_Campus`).
  - *What it proves:* Smooth `FloatType` depth reconstruction across curved organic topography without 8-bit staircase artifacts.
- [ ] **3. `Sector_JP` — Toyohashi, Japan (`34°46'N 137°23'E`):**
  - *Signature Silhouette:* High-density vertical tower cluster (`Struct_JP_Towers`, `8m–16m` high) + an elevated Shinkansen/monorail viaduct (`Util_JP_Viaduct`) cutting across at `6m` height + cylindrical industrial storage silos (`Util_JP_Silos`).
  - *What it proves:* Severe vertical step discontinuities, cylindrical surface curvature, and multi-level viaduct underpass occlusion zones.
- [ ] **4. `Sector_BE` — Leuven, Belgium (`50°52'N 04°42'E`):**
  - *Signature Silhouette:* Historic square (`Terrain_BE_Plaza`) framed by narrow houses with pitched roofs (`35°–50°` slope) and stepped gable facades (`Struct_BE_Gables`) + a tall Library Belfry clock-tower spire (`Landmark_BE_Belfry`, `~16m` high).
  - *What it proves:* Oblique roof plane reconstruction and spatial resolution (`stride`) sensitivity along stepped gable ridges.
- [ ] **Polycount Target:** `5,000 – 20,000 triangles` per sector (`~20k – 80k tris` total across all 4 sectors — with Draco compression and zero textures, each `.glb` is only `~150–400 KB`!).

#### E. Drone Hierarchy & Pivot Guidelines (`public/models/drone.glb`)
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
