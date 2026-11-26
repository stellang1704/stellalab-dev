# Specification: Time-of-Day Multi-Group Lightmap Interpolation & High-Poly ArchViz Pipeline (Pillar 01 — Lightspace)

## Problem Statement

In the current Pillar 01 (`Hybrid Architectural Lighting — Lightspace`) implementation, static Global Illumination (`uv1` lightmaps) is decoupled from the dynamic sun (`DirectionalLight`), but only **three discrete lightmaps** (`daylight`, `golden`, `night`) exist and are swapped abruptly only when a user clicks a scenario preset button. When the user drags the **Sun elevation** slider continuously across the sky (`-10°` to `80°`), the indirect bounce light inside the penthouse remains frozen at whichever preset was last clicked, while a fallback `HemisphereLight` delta-fill attempts to approximate elevation changes — resulting in indoor sky-light leakage through the ceiling and colour mismatch between direct sunlight and indirect bounce.

Additionally, as the penthouse scene transitions from a procedural blockout to a production-scale duplex architectural model (`300k–800k+` triangles across multiple rooms and interior furniture zones), a single `2048 × 2048` lightmap cannot provide sufficient texel density across both large structural surfaces and detailed interior props, while rendering continuous per-frame shadow maps and uncompressed RGBA textures would bottleneck GPU frame rates and VRAM.

## Solution

Upgrade Pillar 01 to a **Time-of-Day Multi-Group Lightmap Interpolation** system driven continuously by **Sun Elevation (`-10°` to `90°`)** in **Linear sRGB working space** prior to **ACES Filmic Tone Mapping**, combined with a **Multi-Group / Zone-Based KTX2 Lightmap Registry** and **On-Demand Shadow Map Updates** for high-poly architectural performance:

1. **Four Canonical Elevation Keyframe States & HUD Presets:**
   - **High Noon (`midday` — `75°` elevation):** Crisp zenith sky bounce, high neutral indirect energy (clamped at `100% LM_Midday` for `el >= 75°`).
   - **Natural Daylight (`daylight` — `40°` elevation):** Balanced warm-neutral daytime indirect bounce.
   - **Golden Hour (`golden` — `12°` elevation):** Deep amber-orange low-angle sky and warm interior bounce.
   - **Night Gathering (`night` — blend completes at `0°` elevation, preset rests at `-8°`):** Exterior sky/sun extinguished (`el <= 0°` clamped at `100% LM_Night`), leaving warm interior cove and architectural artificial bounce.

2. **Two-Texture Bracketing Shader Interpolation (`onBeforeCompile`):**
   - For any sun elevation angle, the mathematical engine determines the active bracketing pair `(fromId, toId)` and normalized blend factor `t ∈ [0, 1]`.
   - Each material binds only **two** adjacent lightmaps for its assigned zone (`material.lightMap = LM_A` on `uv1` / `channel = 1`, and custom uniform `uLightMapB = LM_B`, `uLightMapMix = t`) for both standard PBR materials and the false-colour **Relative Illuminance Heatmap** clay override.
   - The fragment shader performs `mix(texelA, texelB, clamp(uLightMapMix, 0.0, 1.0))` strictly in **Linear Color Space** before multiplying by `lightMapIntensity` and passing through ACES Filmic tone mapping.

3. **Full Dynamic Environment & HUD Synchronization:**
   - Dragging the **Sun elevation** slider continuously interpolates direct sun colour, direct sun intensity (extinguishing cleanly at `el <= 0°`), sky/fog background colour, and interior cove `PointLight` intensity using the exact same elevation bracket `(fromId, toId, t)`.
   - The 4 HUD preset buttons automatically highlight (`.on`) whichever canonical scenario is nearest to the current sun elevation, and a live **`GI Blend`** telemetry readout on the HUD displays the active bracket and percentage (e.g., `Daylight → Golden · 42%`).
   - The legacy elevation-based `HemisphereLight` delta-fill is removed completely, eliminating indoor ceiling light leaks and double-counted sky irradiance.

4. **6-Zone Double-Height Duplex Lightmap Architecture & High-Poly GPU Optimization:**
   - Standardizes **6 canonical lightmap groups (`24` `.ktx2` maps total, `~96 MB VRAM`)** tailored to a double-height duplex penthouse (`LM_struct1`, `LM_struct2`, `LM_living`, `LM_kitchen`, `LM_bed1`, `LM_circ`), keeping the full double-height living-room wall unbroken inside `LM_struct1`, placing the Level 1 balcony architectural shell into `LM_struct2` for balanced texel density, and omitting unused secondary rooms (Bedroom 2 / Toilet) behind closed doors.
   - Each group owns its own 4 time-of-day lightmap textures (`2048²` or `1024²`) on `uv1` while sharing the single global blend factor `uLightMapMix = t` (keeping fragment shader cost fixed at **2 texture lookups per pixel** regardless of how many room zones exist), with **progressive lazy-loading** (loading the default `daylight` keyframe first for fast first paint, then streaming `midday`, `golden`, and `night` in the background).
   - Enables **On-Demand Directional Shadow Maps (`renderer.shadowMap.autoUpdate = false`)**, triggering `renderer.shadowMap.needsUpdate = true` only when sun azimuth or elevation changes (and restoring `renderer.shadowMap.autoUpdate = true` on route unmount), cutting geometry vertex load in half during navigation on `350k–650k` triangle scenes.
   - Standardizes a zero-loss **Blender Cycles (32-bit Float Bake, Nishita Sky `Sun Disc: OFF`, `Diffuse` `Direct + Indirect` ON, `Color` OFF, `Glossy` OFF) → 16-bit PNG (`Save As Render: OFF`) → KTX2 (`UASTC` + `--assign_oetf linear` + Zstd)** asset pipeline, plus `gltf-transform` WebP/Draco compression for `.glb` PBR textures.

5. **3-Mode Interactive Virtual Tour Navigation (`Click-to-Move`, `WASD Walk`, `Dollhouse / The Sims`):**
   - **Mode 1 — `Click-to-Move` (Virtual Tour / Matterport style):** Hovering over walkable surfaces (`Collider_Floor`) displays a subtle floor target reticle ring; clicking smoothly glides the camera via GSAP to that point at human eye height (`1.65 m`) with 360° look-around and quick room-waypoint buttons (`Living`, `Kitchen & Dining`, `Master Bedroom`, `Balcony`).
   - **Mode 2 — `Walk (WASD)` (First-Person Walkthrough with Collision):** Free keyboard movement (`W/A/S/D` or arrow keys) with smooth wall-sliding collision against an invisible low-poly `Collider_Walls` proxy (`~0.35 m` radius) and smooth staircase traversal along a sloped ramp inside `Collider_Floor` (`Y = hit.y + 1.65 m`) so the viewer never clips through walls, kitchen islands, or Level 2 railings.
   - **Mode 3 — `Dollhouse` (The Sims-Style Overhead Cutaway):** Elevated 360° `OrbitControls` overview that automatically hides the `Ceiling` object (`ceiling.visible = false`) and leverages single-sided (`FrontSide`) exterior walls so walls between the camera and interior automatically become see-through from any orbit angle.

6. **WebXR Immersive VR Walkthrough (`immersive-vr` + `Collider_Floor` Teleportation):**
   - Enables optional **WebXR (`renderer.xr.enabled = true`)** session entry via a clean **`Enter VR`** HUD trigger (automatically shown/enabled when `navigator.xr.isSessionSupported('immersive-vr')` resolves true on standalone headsets such as Meta Quest, PCVR browsers, or the Chrome *Immersive Web Emulator*, and gracefully hidden/disabled on non-XR devices with zero overhead).
   - Mounts a dedicated `cameraRig` (`THREE.Group`) around the active camera so VR tracking origin aligns at floor datum (`Y = 0`) and controller ray-teleportation reuses the exact same `Collider_Floor` proxy mesh (including the sloped stair ramp) for smooth, motion-sickness-free teleportation across Level 1, Balcony, and Level 2.
   - Keeps baked `.ktx2` lightmaps and on-demand directional shadow caching active in stereo XR to sustain 72–90 FPS, and cleanly restores desktop `OrbitControls` and camera pose on `sessionend` or route unmount.

## User Stories

1. As a portfolio reviewer or technical evaluator dragging the **Sun elevation** slider from `90°` down to `-10°`, I want the baked indirect global illumination across all walls, floors, and furniture to transition smoothly through High Noon, Natural Daylight, Golden Hour, and Night Gathering without abrupt texture popping, so that the interior lighting responds continuously to the sun's physical altitude.
2. As a visitor clicking any of the 4 scenario preset buttons (**High Noon**, **Natural Daylight**, **Golden Hour**, **Night Gathering**), I want the sun azimuth, sun elevation, sky backdrop, interior cove light, and blended lightmaps to animate smoothly via GSAP over `0.8s` to that scenario's canonical state, so that I can inspect curated architectural lighting moods with one click.
3. As a visitor manually dragging the **Sun elevation** slider away from a preset, I want the active (`.on`) highlight on the 4 preset buttons to automatically track the nearest canonical preset and the HUD **`GI Blend`** readout to display the live interpolation state (e.g., `Midday → Daylight · 65%` or `Night · 100%`), so that the shader's real-time GI blending is transparent and verifiable.
4. As a user toggling the **Relative Illuminance Heatmap** while dragging the **Sun elevation** slider, I want the false-colour white-clay shader override to perform the exact same two-lightmap linear `mix(LM_A, LM_B, t)` on `uv1` against the fixed `HEATMAP_REF` scale, so that the radiometric heatmap accurately reflects the interpolated indirect + direct irradiance at every elevation angle.
5. As a user orbiting and zooming the camera (`OrbitControls`) around a high-poly duplex penthouse (`300k–800k+` triangles) while the sun angle is stationary, I want the `DirectionalLight` shadow map to reuse its cached depth texture (`renderer.shadowMap.autoUpdate = false`) rather than re-rendering hundreds of thousands of shadow triangles every frame, so that camera navigation stays at a locked 60–120 FPS.
6. As a user dragging the **Sun azimuth** or **Sun elevation** slider, I want the renderer shadow map to flag `renderer.shadowMap.needsUpdate = true` immediately on angle change, so that real-time direct sun shadows remain crisp and accurate while moving the sun.
7. As a 3D Technical Artist partitioning a large penthouse into multiple UV1 lightmap atlases (e.g., `structure`, `living`, `dining`, `kitchen`, `balcony`), I want a `LightmapGroupRegistry` that maps each mesh/material group to its own 4 time-of-day lightmaps while sharing the global `uLightMapMix` factor, so that every room achieves high texel density without increasing per-pixel fragment shader texture lookups beyond 2.
8. As a 3D Technical Artist viewing the interior rooms from below or inside (Living, Dining, Kitchen, Balcony waypoints), I want zero `HemisphereLight` sky leakage bleeding through the ceiling slab, so that shaded corners and undersides of furniture retain accurate Cycles-baked contact shadowing.
9. As a 3D Technical Artist exporting baked lightmaps from Blender Cycles, I want a documented, deterministic checklist for baking in 32-bit float (without diffuse surface albedo or direct sun shadows), saving lossless 16-bit PNGs (`Save As Render: OFF`) and archival 16-bit Half-Float ZIP `.exr` files, and converting to `.ktx2` (`UASTC` + linear OETF), so that converted textures exhibit zero colour shift and zero 8-bit gradient banding in Three.js.
10. As an automated verification script running `verify-3d-math` and `npm test`, I want all materials in Pillar 01 to preserve `aoMap === null`, `material.lightMap.channel === 1` (`uv1`), linear working space (`NoColorSpace`), `ACESFilmicToneMapping`, and the controlled `PointLight` `1/d² · cos θ` GPU readback validation, so that existing radiometric guarantees remain 100% intact.
11. As a visitor on a WebXR-capable headset (or desktop Chrome with the Immersive Web Emulator), I want an **`Enter VR`** button on the Lightspace HUD that launches an `immersive-vr` stereo session where I can teleport smoothly across `Collider_Floor` (Level 1, Balcony, and Level 2) using VR controllers and return cleanly to desktop controls when exiting VR.

## Implementation Decisions

- **Canonical 4-Keyframe Scenario Schema (`LIGHTING_SCENARIOS` & `LIGHTSPACE_KEYFRAMES`):**
  - Expand `LIGHTING_SCENARIOS` in the pure math module to 4 ordered elevation keyframes:
    1. `midday`: `{ id: 'midday', label: 'High Noon', sunElevationDeg: 75, bakeElevationDeg: 75, sunAzimuthDeg: 165, sun: true, sunIntensity: 3.4, sunColor: 0xfff8ef, skyColor: 0xaec6de, coveLed: 0.0 }`
    2. `daylight`: `{ id: 'daylight', label: 'Natural Daylight', sunElevationDeg: 40, bakeElevationDeg: 40, sunAzimuthDeg: 135, sun: true, sunIntensity: 3.0, sunColor: 0xfff1dd, skyColor: 0x9fb6cc, coveLed: 0.0 }`
    3. `golden`: `{ id: 'golden', label: 'Golden Hour', sunElevationDeg: 12, bakeElevationDeg: 12, sunAzimuthDeg: 250, sun: true, sunIntensity: 2.2, sunColor: 0xff9e58, skyColor: 0xd99a6c, coveLed: 0.35 }`
    4. `night`: `{ id: 'night', label: 'Night Gathering', sunElevationDeg: -8, bakeElevationDeg: 0, sunAzimuthDeg: 260, sun: false, sunIntensity: 0.0, sunColor: 0xff8a40, skyColor: 0x0b0f1a, coveLed: 1.0 }`
  - Update the `#ls-el` slider domain to `min="-10" max="90" step="1"`.

- **Pure Elevation Bracketing & Environment Interpolation Engine (`computeLightmapBracket`):**
  - Add a pure, deterministic function `computeLightmapBracket(elevationDeg)` in the math module (zero Three.js imports so it runs directly in Node tests):
    - For `el >= 75°`: `{ fromId: 'midday', toId: 'midday', t: 0, nearestId: 'midday' }`.
    - For `40° <= el < 75°`: `{ fromId: 'daylight', toId: 'midday', t: (el - 40) / (75 - 40), nearestId }` (or descending order `fromId: 'midday', toId: 'daylight', t: (75 - el) / (75 - 40)` — standardized descending from high elevation to low elevation so `t = 0` is the upper keyframe and `t = 1` is the lower keyframe:
      - `el >= 75°`: `fromId = 'midday'`, `toId = 'midday'`, `t = 0`
      - `40° <= el < 75°`: `fromId = 'midday'`, `toId = 'daylight'`, `t = (75 - el) / 35`
      - `12° <= el < 40°`: `fromId = 'daylight'`, `toId = 'golden'`, `t = (40 - el) / 28`
      - `0° < el < 12°`: `fromId = 'golden'`, `toId = 'night'`, `t = (12 - el) / 12`
      - `el <= 0°`: `fromId = 'night'`, `toId = 'night'`, `t = 0`
    - Returns `{ fromId, toId, t, nearestId, sunIntensity, coveLed, sunColorRgb, skyColorRgb, blendLabel }` where scalar and linear-RGB environment properties are linearly interpolated across the active bracket.

- **Two-Texture GLSL Lightmap Blend (`onBeforeCompile`):**
  - Every lightmapped `MeshStandardMaterial` (and its paired `makeClayHeatmapMaterial` clone) is enhanced via `onBeforeCompile`:
    - `material.lightMap` is assigned the group's `fromId` texture (`channel = 1`, `colorSpace = THREE.NoColorSpace`). Keeping `material.lightMap` non-null ensures Three.js natively defines `USE_LIGHTMAP` and `vLightMapUv`, and satisfies the telemetry check `m.material.lightMap?.channel === 1`.
    - Custom uniforms `uLightMapB` (`{ value: groupTextures[toId] }`) and `uLightMapMix` (`{ value: t }`) are injected into the fragment shader.
    - `#include <lightmap_fragment>` is patched so the sampled lightmap irradiance is computed as:
      `vec4 lightMapTexel = mix(texture2D(lightMap, vLightMapUv), texture2D(uLightMapB, vLightMapUv), clamp(uLightMapMix, 0.0, 1.0));`
      `reflectedLight.indirectDiffuse += PI * lightMapTexel.rgb * lightMapIntensity * BRDF_Lambert(diffuseColor.rgb);` (matching Three.js's internal `lightmap_fragment` physical scaling across standard and clay materials).
    - Uses distinct `customProgramCacheKey` values (`'pbr-lm-blend-v1'` and `'clay-heatmap-lm-blend-v1'`) so Three.js compiles the shader programs only once and shares them across all materials.

- **Multi-Group Lightmap Registry (`LightmapGroupRegistry`):**
  - Defines the 6 canonical lightmap groups (`struct1`, `struct2`, `living`, `kitchen`, `bed1`, `circ`), each owning 4 time-of-day textures (`midday`, `daylight`, `golden`, `night`).
  - Each mesh resolves its group from `userData.lightmapGroup` or object/parent prefix `LM_<group>_*` (excluding `NoLM_*` glass/metals/emissives and `Collider_*` invisible proxy meshes).
  - Supports **progressive lazy-loading** for `.ktx2` files: loads the 6 default `daylight` lightmaps first for rapid first paint, then loads the remaining 18 maps (`midday`, `golden`, `night`) asynchronously in the background.
  - Procedural fallback generator is upgraded from `Uint8Array` to **`THREE.FloatType` (`Float32Array`) Linear `DataTexture`** with distinct spatial/zone characteristics for all 4 keyframes when `.glb`/`.ktx2` assets are not yet present in `public/models/lightspace/`.

- **3-Mode Interactive Navigation & Lightweight Collision Proxy (`Collider_Floor` & `Collider_Walls`):**
  - Expose a 3-mode HUD switcher (`Click-to-Move` | `WASD Walk` | `Dollhouse`) alongside quick room waypoints (`Living`, `Kitchen & Dining`, `Master Bedroom`, `Balcony`).
  - Never run collision raycasts against the `350k–650k` triangle visual meshes; instead, bind all floor/stair raycasts and horizontal wall-sliding checks to two invisible (`visible = false`), low-poly (`100–300 tris`) proxy meshes: `Collider_Floor` (walkable floors + smooth sloped stair ramp) and `Collider_Walls` (exterior walls, glass railings, large furniture bounding boxes).
  - In `Dollhouse` mode, hide `Ceiling` automatically (`ceiling.visible = false`) and maintain `FrontSide` backface culling on exterior walls for unobstructed 360° The Sims-style cutaway inspection.

- **High-Poly Shadow & Lighting Optimization:**
  - Remove `HemisphereLight` completely from the scene graph.
  - Set `renderer.shadowMap.autoUpdate = false` on mount (restoring `true` on unmount). Inside `applySun()`, set `renderer.shadowMap.needsUpdate = true` whenever `sun.visible` is true and azimuth/elevation updates.

- **WebXR Immersive VR Walkthrough (`immersive-vr`):**
  - Wrap the Pillar 01 camera in a `cameraRig` `THREE.Group` so VR headset pose stays grounded at `local-floor` reference space while teleportation moves the rig to `(hit.x, hit.y, hit.z)` on `Collider_Floor`.
  - Feature-detect `navigator.xr?.isSessionSupported('immersive-vr')` asynchronously on mount; expose an **`Enter VR`** HUD button only when supported (or gracefully disabled with tooltip when unavailable) and ensure `renderer.xr.enabled` is toggled cleanly on mount/unmount without affecting other routes.
  - Bind WebXR controller `selectstart` / `selectend` ray-arc intersection against `Collider_Floor` with a floor teleport ring marker, disabling desktop `OrbitControls` during active XR sessions and restoring desktop state on `sessionend`.

## Testing Decisions

- **Philosophy:** Test observable mathematical and state outputs at the highest pure-module seam (`src/math/lightspaceMath.js`), plus GPU/telemetry invariants via `verify-3d-math`, without coupling tests to internal Three.js shader string replacements.
- **Primary Seam Under Test (`src/math/lightspaceMath.js`):**
  1. **4-Scenario Schema Integrity:** Verify `LIGHTING_SCENARIOS` exposes `midday`, `daylight`, `golden`, and `night` with strictly decreasing `bakeElevationDeg` (`75° > 40° > 12° > 0°`) and valid linear parameters.
  2. **Elevation Bracketing & Continuity (`computeLightmapBracket`):**
     - Exact keyframe hits (`75°`, `40°`, `12°`, `0°`) yield `t = 0` (or exact endpoint equivalence) and matching `nearestId`.
     - Clamping above `75°` (e.g., `90°`) locks `100% midday` (`fromId = 'midday', toId = 'midday', t = 0`).
     - Clamping at or below `0°` (e.g., `0°`, `-8°`, `-10°`) locks `100% night` (`fromId = 'night', toId = 'night', t = 0`, `sunIntensity = 0`, `coveLed = 1`).
     - Mid-interval angles (e.g., `57.5°` between `75°` and `40°`, `26°` between `40°` and `12°`, `6°` between `12°` and `0°`) yield `t = 0.5` (`±1e-6`) and monotonically interpolated `sunIntensity` and `coveLed`.
     - Continuity across boundaries: approaching `40°` from above (`40.001°`) and below (`39.999°`) produces identical effective lightmap weights and environment intensities.
  3. **Existing Radiometric Tests:** Preserve all existing `1/d²` and `cos θ` Lambertian sweep tests and `verify-3d-math` assertions.
- **Prior Art:** `tests/loader.test.js` (`node --test`) and the `verify-3d-math` verification skill.

## Out of Scope

- Authoring or committing the final 300k–800k triangle Blender penthouse `.glb` and baked `.ktx2` files in this code-pipeline step (the code will ship with `FloatType` linear multi-group procedural lightmaps and the asset loader hook ready for the user's Blender exports).
- Real-time dynamic GI bounce recomputation when rotating **Sun azimuth** (azimuth rotates the real-time `DirectionalLight` and its shadows, while indirect lightmaps are parameterized by sun elevation).
- Real-time planar reflections or screen-space reflections (SSR).

## Further Notes

### ✅ Checklist 1: Pre-Build & Code Implementation Verification Gate (For Agent & User Before Shipping Code)

Before marking the code implementation complete, verify every item below:
- [ ] **Math & Unit Tests (`npm test`):** `LIGHTING_SCENARIOS` has 4 keyframes (`midday`, `daylight`, `golden`, `night`) and `computeLightmapBracket(el)` passes boundary, midpoint, clamping (`[-10°, 90°]`), and continuity tests.
- [ ] **Shader 2-Texture Mix (`onBeforeCompile`):** Both standard PBR materials and Clay Heatmap materials blend `lightMap` (`uv1`) and `uLightMapB` (`uv1`) by `uLightMapMix` in Linear space before ACES Filmic tone mapping.
- [ ] **Multi-Group Lightmap Registry:** Meshes tagged with different `lightmapGroup` IDs (`structure`, `living`, `dining`, `kitchen`, `balcony`) bind their own group's `(LM_A, LM_B)` pair while sharing the global blend factor `t`.
- [ ] **Zero Hemisphere Leak & On-Demand Shadows:** `HemisphereLight` is removed; `renderer.shadowMap.autoUpdate === false` during Lightspace and `renderer.shadowMap.needsUpdate = true` fires only when sun angles change.
- [ ] **HUD Sync & Telemetry:** 4 preset buttons render on the HUD, `.on` tracks `nearestId` when dragging `#ls-el` (`-10°` to `90°`), `#ls-blend` displays the live `GI Blend` status string, and `verify-3d-math` (`aoMapNullAll === true`, `lightMapOnUv1 === true`, `pointLightTest` max error `< 1e-3`) passes with zero WebGL/console errors.

---

### 🎨 Checklist 2: Blender Optimization, 6-Zone Packing, Cycles Baking & `.glb`/`.ktx2` Handoff Checklist

Use this checklist when preparing and exporting the Duplex Penthouse `.glb` (`public/models/lightspace/penthouse.glb`) and 24 baked `.ktx2` lightmaps (`public/models/lightspace/lightmaps/<zone>_<keyframe>.ktx2`):

#### A. Polycount Optimization, 10-Object Join Hierarchy & Colliders (`.glb` Export)
- [ ] **Polycount Target (`350k – 650k tris`):** Decimate high-poly plants (`15k–35k/plant`), soft fabrics/pillows/curtains (`Ratio 0.15–0.25`, Subdiv `0–1`), and planar walls (`Planar Decimate 1°–2°`); omit Bedroom 2 & Toilet interiors behind closed doors.
- [ ] **Material Consolidation (`25–35` shared PBR materials):** Reuse shared wood, marble, fabric, paint, and metal materials. Keep `NoLM_*` non-lightmapped materials (glass, mirror, pure metals `Metalness >= 0.85`, emissives) using `UV0` Normal/Roughness maps + PMREM reflections only.
- [ ] **Canonical 10-Object Joined Outliner (Unify `UVMap` name BEFORE pressing `Ctrl + J`!):**
  - `LM_struct1_Main` (`2048²`: All Level 1 walls/floors/ceilings + **full unbroken double-height Living wall** + entry & stair shaft)
  - `LM_struct2_Main` (`2048²`: Master Bedroom 1 shell + small Level 2 corridor + **Level 1 Balcony architectural shell**)
  - `Ceiling` *(Separate object so `Dollhouse` cutaway hides it; packed on `UV1` together with `LM_struct2_Main`)*
  - `LM_living_Main` (`2048²`: Living room furniture — Hero #1)
  - `LM_kitchen_Main` (`2048²`: Kitchen island, cabinetry, dining table & chairs — Hero #2)
  - `LM_bed1_Main` (`1024²` or `2048²`: Master Bedroom 1 furniture — Hero #3)
  - `LM_circ_Main` (`1024²`: Entry console, stair treads/railings, Level 2 balustrade, outdoor balcony furniture & planters)
  - `NoLM_Glass`, `NoLM_Metals`, `NoLM_Emissive` *(Excluded from `LightmapUV`)*
- [ ] **Low-Poly Invisible Walk Colliders (`100–300 tris` total):**
  - `Collider_Floor`: Flat walkable planes on Level 1, Balcony, Level 2 Corridor, Master Bedroom 1 + **1 smooth sloped Ramp plane** over the staircase (no jagged steps!).
  - `Collider_Walls`: Simple vertical planes along walls, glass doors, Level 2 open balustrade + simple boxes around large furniture (sofa, kitchen island, bed).
- [ ] **Dual UV Channels (`UVMap` & `LightmapUV`) & Draco + `gltf-transform`:**
  - `UVMap` (`uv0`): Tiled PBR textures (marble, wood, fabric, normal/roughness).
  - `LightmapUV` (`uv1`): **0% overlap**, packed per zone in `[0, 1]` with **`Island Margin = 0.006 – 0.008`** (`12–16px` at `2048²`).
  - Export `.glb` with Draco compression, then run `gltf-transform` to cap PBR textures at `1024px` and compress embedded PBR textures to `WebP`/`KTX2` (`~10–18 MB` final `.glb`).

#### B. Blender Cycles Baking Rules (6 Zones × 4 Elevation States = 24 Maps)
- [ ] **3 Daytime Keyframes (`midday 75°`, `daylight 40°`, `golden 12°`):**
  - Turn **OFF** standalone Cycles `Sun Lamp`; use **World `Sky Texture (Nishita)`** with **`Sun Disc: OFF`** at elevations `75°`, `40°`, and `12°` (`golden` may add `~30%` warm interior cove fill).
- [ ] **Night Keyframe (`night <= 0°`):**
  - Turn **OFF** World Sky (`Strength = 0`); turn **ON `100%`** of all interior cove LEDs, pendants, and accent fixtures.
- [ ] **Exact Cycles Bake Settings (Includes Marble & Wood Floors — NO Glossy!):**
  - `Bake Type`: **`Diffuse`** *(NEVER `Combined` or `Glossy`!)*
  - `Contributions`: **`Direct`: ON**, **`Indirect`: ON**, **`Color`: OFF** *(pure irradiance — no double albedo)*.
  - `Samples`: `128–256`, **`Denoise`: OpenImageDenoise** (`Albedo and Normal`), `Max Bounces`: Diffuse `4` / Total `6–8`, `Margin`: `16 px`.
  - Target `Image Texture` node: **`32-bit Float`: ON** (`2048²` for `struct1`, `struct2`, `living`, `kitchen`; `1024²` for `bed1`, `circ`).

#### C. Zero-Loss Master Save & `.ktx2 (UASTC)` Conversion
- [ ] **Archival Master (Local Backup):** `OpenEXR (.exr)` · `RGB` · `Float (Half)` · Codec: `ZIP (Lossless)`.
- [ ] **Conversion Master (`PNG 16-bit`, named `<zone>_<keyframe>.png`):**
  - `File Format`: `PNG` · `Color`: `RGB` · `Color Depth`: **`16`** · `Compression`: `15%` · **⚠️ `Save As Render`: OFF (Unchecked)**.
- [ ] **Batch Convert to `.ktx2` (`UASTC` + Linear OETF):**
  - Convert all 24 PNGs via `toktx --t2 --encode uastc --uastc_quality 4 --zcmp 18 --genmipmap --assign_oetf linear` (`THREE.NoColorSpace`).
