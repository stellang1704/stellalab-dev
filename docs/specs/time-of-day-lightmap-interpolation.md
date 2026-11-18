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

4. **Multi-Group / Zone-Based Lightmap Architecture & High-Poly GPU Optimization:**
   - Supports `N` independent lightmap groups (`structure`, `living`, `dining`, `kitchen`, `balcony`, `mezzanine`, etc.), where each group owns its own 4 time-of-day lightmap textures (`2048²` or `1024²`) on `uv1` while sharing the single global blend factor `uLightMapMix = t` (keeping fragment shader cost fixed at **2 texture lookups per pixel** regardless of how many room zones exist).
   - Enables **On-Demand Directional Shadow Maps (`sun.shadow.autoUpdate = false`)**, triggering `sun.shadow.needsUpdate = true` only when sun azimuth or elevation changes, cutting geometry vertex load in half during `OrbitControls` camera navigation on `300k–800k+` triangle scenes.
   - Standardizes a zero-loss **Blender Cycles (32-bit Float Bake) → 16-bit PNG (`Save As Render: OFF`) → KTX2 (`UASTC` + `--assign_oetf linear` + Zstd)** asset pipeline to reduce GPU VRAM usage by 75%–80% without colour shift or gradient banding.

## User Stories

1. As a portfolio reviewer or technical evaluator dragging the **Sun elevation** slider from `90°` down to `-10°`, I want the baked indirect global illumination across all walls, floors, and furniture to transition smoothly through High Noon, Natural Daylight, Golden Hour, and Night Gathering without abrupt texture popping, so that the interior lighting responds continuously to the sun's physical altitude.
2. As a visitor clicking any of the 4 scenario preset buttons (**High Noon**, **Natural Daylight**, **Golden Hour**, **Night Gathering**), I want the sun azimuth, sun elevation, sky backdrop, interior cove light, and blended lightmaps to animate smoothly via GSAP over `0.8s` to that scenario's canonical state, so that I can inspect curated architectural lighting moods with one click.
3. As a visitor manually dragging the **Sun elevation** slider away from a preset, I want the active (`.on`) highlight on the 4 preset buttons to automatically track the nearest canonical preset and the HUD **`GI Blend`** readout to display the live interpolation state (e.g., `Midday → Daylight · 65%` or `Night · 100%`), so that the shader's real-time GI blending is transparent and verifiable.
4. As a user toggling the **Relative Illuminance Heatmap** while dragging the **Sun elevation** slider, I want the false-colour white-clay shader override to perform the exact same two-lightmap linear `mix(LM_A, LM_B, t)` on `uv1` against the fixed `HEATMAP_REF` scale, so that the radiometric heatmap accurately reflects the interpolated indirect + direct irradiance at every elevation angle.
5. As a user orbiting and zooming the camera (`OrbitControls`) around a high-poly duplex penthouse (`300k–800k+` triangles) while the sun angle is stationary, I want the `DirectionalLight` shadow map to reuse its cached depth texture (`sun.shadow.autoUpdate = false`) rather than re-rendering hundreds of thousands of shadow triangles every frame, so that camera navigation stays at a locked 60–120 FPS.
6. As a user dragging the **Sun azimuth** or **Sun elevation** slider, I want the `DirectionalLight` shadow map to flag `sun.shadow.needsUpdate = true` immediately on angle change, so that real-time direct sun shadows remain crisp and accurate while moving the sun.
7. As a 3D Technical Artist partitioning a large penthouse into multiple UV1 lightmap atlases (e.g., `structure`, `living`, `dining`, `kitchen`, `balcony`), I want a `LightmapGroupRegistry` that maps each mesh/material group to its own 4 time-of-day lightmaps while sharing the global `uLightMapMix` factor, so that every room achieves high texel density without increasing per-pixel fragment shader texture lookups beyond 2.
8. As a 3D Technical Artist viewing the interior rooms from below or inside (Living, Dining, Kitchen, Balcony waypoints), I want zero `HemisphereLight` sky leakage bleeding through the ceiling slab, so that shaded corners and undersides of furniture retain accurate Cycles-baked contact shadowing.
9. As a 3D Technical Artist exporting baked lightmaps from Blender Cycles, I want a documented, deterministic checklist for baking in 32-bit float (without diffuse surface albedo or direct sun shadows), saving lossless 16-bit PNGs (`Save As Render: OFF`) and archival 16-bit Half-Float ZIP `.exr` files, and converting to `.ktx2` (`UASTC` + linear OETF), so that converted textures exhibit zero colour shift and zero 8-bit gradient banding in Three.js.
10. As an automated verification script running `verify-3d-math` and `npm test`, I want all materials in Pillar 01 to preserve `aoMap === null`, `material.lightMap.channel === 1` (`uv1`), linear working space (`NoColorSpace`), `ACESFilmicToneMapping`, and the controlled `PointLight` `1/d² · cos θ` GPU readback validation, so that existing radiometric guarantees remain 100% intact.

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
  - Defines logical lightmap groups (defaulting to `'structure'` for architectural shell meshes and `'interior'` / room-zone IDs `'living'`, `'dining'`, `'kitchen'`, `'balcony'` for furniture/zone meshes).
  - Each mesh registers its `userData.lightmapGroup` (resolved from `userData.lightmapGroup`, parent collection/group prefix `LM_<group>_`, or fallback `'structure'`).
  - When `applyElevationState(el)` runs, each material updates its `material.lightMap = registry[group][fromId]`, `uLightMapB.value = registry[group][toId]`, and `uLightMapMix.value = t` without recompiling shaders.
  - Procedural fallback generator is upgraded from `Uint8Array` to **`THREE.FloatType` (`Float32Array`) Linear `DataTexture`** with distinct spatial/zone characteristics for all 4 keyframes, while exposing an asynchronous asset loader interface ready for `.ktx2` (`KTX2Loader`) and `.webp`/`.hdr` files.

- **High-Poly Shadow & Lighting Optimization:**
  - Remove `HemisphereLight` completely from the scene graph.
  - Set `sun.shadow.autoUpdate = false` on the `DirectionalLight`. Inside `applySun()`, set `sun.shadow.needsUpdate = true` whenever `sun.visible` is true and azimuth/elevation updates.
  - Maintain named object lookup for `Ceiling` (`ceiling.visible = state.view !== 'macro'`) so imported `.glb` scenes retain automatic roof cutaway in Macro view.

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
- [ ] **Zero Hemisphere Leak & On-Demand Shadows:** `HemisphereLight` is removed; `sun.shadow.autoUpdate === false` and `sun.shadow.needsUpdate = true` fires only when sun angles change.
- [ ] **HUD Sync & Telemetry:** 4 preset buttons render on the HUD, `.on` tracks `nearestId` when dragging `#ls-el` (`-10°` to `90°`), `#ls-blend` displays the live `GI Blend` status string, and `verify-3d-math` (`aoMapNullAll === true`, `lightMapOnUv1 === true`, `pointLightTest` max error `< 1e-3`) passes with zero WebGL/console errors.

---

### 🎨 Checklist 2: Blender Cycles → 16-bit PNG → KTX2 Production Asset Checklist (For 3D Asset Handoff)

Use this checklist when preparing and exporting the high-poly Duplex Penthouse `.glb` and baked lightmaps from Blender:

#### A. Geometry, Hierarchy & UV Channels (`.glb` Export)
- [ ] **Separate Cutaway Ceiling Object:** Keep the roof/ceiling slab as a distinct object named `Ceiling` so `Macro cutaway` view can hide it automatically (`ceiling.visible = view !== 'macro'`).
- [ ] **Group / Tag Meshes by Lightmap Zone:** Assign meshes to collections/parents or custom properties matching their lightmap group ID (e.g., `structure`, `living`, `dining`, `kitchen`, `balcony`, `mezzanine`) and merge static meshes that share both material and lightmap group to keep draw calls low (`~20–45` draw calls).
- [ ] **Shadow Caster Tiering:** Keep `castShadow` enabled on `structure` (walls, slabs, window mullions, stairs) and primary large furniture (sofa frame, dining table, kitchen island); small high-poly decorative props can disable shadow casting (`userData.castShadow = false`) while keeping `receiveShadow = true`.
- [ ] **Dual UV Channels (`uv0` & `uv1`):**
  - Channel 0 (`UVMap` → `uv`): Tiled/overlapping allowed for PBR BaseColor, Normal, and ORM maps.
  - Channel 1 (`LightmapUV` → `uv1`): **0% overlapping**, packed within `[0, 1]` per lightmap group (`structure`, `living`, etc.) with **`8px – 16px` island margin** (`0.004 – 0.008` at `2048²`) to prevent bilinear/mipmap seam bleeding.
- [ ] **Draco Compression:** Export `.glb` with **Draco compression enabled** (`Apply Modifiers` ON, `UVs` ON, `Normals` ON).

#### B. Blender Cycles Baking Rules (4 Elevation States per Group)
- [ ] **4 Canonical Elevation Bakes per Lightmap Group:**
  1. `midday`: Sun elevation `75°` (Sky + indirect sun bounce only; **no direct sun shadow** baked into lightmap).
  2. `daylight`: Sun elevation `40°` (Sky + indirect sun bounce only; **no direct sun shadow**).
  3. `golden`: Sun elevation `12°` (Warm golden sky + indirect sun bounce only; **no direct sun shadow**).
  4. `night`: Sun elevation `<= 0°` (Sun & Sky OFF; bake all interior Cove LEDs and architectural light fixtures).
- [ ] **Pure Irradiance (No Double Albedo):** Bake **Diffuse Indirect** (plus Sky/Emissive environment contribution) **WITHOUT `Color`** (or bake with a temporary pure white `RGB(1, 1, 1)` diffuse material override on all receivers) so surface albedo is not multiplied twice in Three.js.
- [ ] **32-bit Float Bake Target + OpenImageDenoise:** Create target image nodes in Blender with **`32-bit Float` ON** and run Cycles denoise (`OpenImageDenoise`, Pass: `Albedo and Normal`) before saving.

#### C. Zero-Loss Master Save & `.ktx2 (UASTC)` Conversion
- [ ] **Archival Master (Local Blender Backup):** Save a backup copy as **`OpenEXR (.exr)` · `RGB` · `Float (Half)` · Codec: `ZIP (Lossless)`** so exposure can be re-adjusted anytime without re-baking.
- [ ] **Conversion Master (`PNG 16-bit`):** In Blender `Image Editor → Save As`:
  - **File Format:** `PNG`
  - **Color:** `RGB` (no Alpha)
  - **Color Depth:** **`16`** (`16-bit` prevents 8-bit gradient banding on flat walls)
  - **Compression:** `15%` (Lossless)
  - **⚠️ `Save As Render`:** **OFF (Unchecked)** — never bake Blender's AgX/Filmic view transform into the lightmap file.
- [ ] **Convert to `.ktx2` (`UASTC` + Linear OETF):**
  - Compress lightmaps (and Normal/ORM maps) using **`UASTC Level 4` + `Zstd`** with **`--assign_oetf linear`** (`THREE.NoColorSpace` in Three.js) so GPU hardware decodes BC7/ASTC blocks directly in Linear space with zero colour shift and 75%–80% lower VRAM.
  - Compress BaseColor (Albedo) textures using **`UASTC`** with **`--assign_oetf srgb`** (`THREE.SRGBColorSpace`).
