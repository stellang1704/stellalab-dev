# STELLALAB.DEV — Agent Rules (Technical Portfolio)

These rules are always active for this repository. The source of truth for scope and schedule is
the local project plan. When a rule here conflicts with a
casual request, follow the rule and tell the user why.

Stack: Vite + Vanilla JavaScript (ES Modules) + Three.js + GSAP. No UI framework. Deployed on Vercel as an SPA.

---

## 1. Shared Rendering & Color Pipeline (all projects)

- All lighting and radiometric math happens in **Linear sRGB**. Keep `THREE.ColorManagement.enabled = true`.
- Display output: `renderer.outputColorSpace = THREE.SRGBColorSpace` and
  `renderer.toneMapping = THREE.ACESFilmicToneMapping`. Do not swap tone mappers per route.
- Color textures (albedo, emissive) use `texture.colorSpace = THREE.SRGBColorSpace`.
  Data textures (lightmaps baked as linear EXR/HDR, normal, roughness, depth) stay `THREE.NoColorSpace` / linear.
- **Measurement rule:** every numeric readback used as evidence (1/d², cos θ, depth D(u,v)) MUST come from a
  `WebGLRenderTarget` with `type: THREE.FloatType` (or `HalfFloatType`) read via `renderer.readRenderTargetPixels`,
  in linear space, **before** ACES Filmic tone mapping. Never measure from the canvas / screenshots.
- The shared renderer lives in `src/core/SceneManager.js`. Routes must not create their own `WebGLRenderer`.
- Pure math lives in `src/math/*.js` and must not import Three.js (so it can be verified in Node).

## 2. Project 01 — Hybrid Architectural Lighting (`/projects/lightspace`, 60%, anchor)

- **Lightmaps on `uv1`:** static GI comes from three Blender Cycles bakes on the second UV channel
  (`geometry.attributes.uv1`, Three.js r15x+ naming):
  1. Natural Daylight — sky + secondary solar bounce at canonical 45° elevation, no direct sun, no interior lights.
  2. Golden Hour — warm indirect solar bounce at 12° elevation + interior cove LED at 35%, no direct sun.
  3. Night Gathering — 100% interior artificial indirect bounce, no sun, no sky.
  All three are preloaded to the GPU at startup; switching only swaps `material.lightMap`.
- **No `aoMap` at runtime:** indirect occlusion is already inside the baked GI. Always set
  `material.aoMap = null`. Multiplying an aoMap causes double-darkening and is a bug.
- Do not bake direct sun or sharp cast shadows. Direct sun = one `DirectionalLight` with `PCFSoftShadowMap`,
  anchored at each scenario's canonical angle; azimuth/elevation sliders are a preview around the static GI.
- Sky delta-fill: a low-intensity `HemisphereLight` only when elevation deviates from the canonical bake angle
  (document the resulting interior light leaking under Limitations).
- **Heatmap (clay override):** per-material override — `color = white`, `map = null`, **keep `lightMap` on uv1**.
  Never use `scene.overrideMaterial` (it drops per-mesh lightmaps). Use a fixed reference scale across scenarios,
  not per-frame peak normalization. Gradient: blue → green → yellow → red.
- **PointLight validation test (budget 2–3 days):** single `PointLight` with `decay = 2`, `distance = 0`
  (no windowing), white `MeshLambertMaterial` receiver, shadows/HemisphereLight/envMap disabled.
  Two decoupled sweeps: distance d at θ = 0°, and angle θ at fixed d. Model: `E_rel ∝ I·cosθ / d²`.
  Normalize against peak and present trends only — never claim calibrated lux.
- Cut-off gate: freeze features at end of Week 4; remaining items go to Limitations.

## 3. Project 02 — Drone Spatial Scanning & 3D Reconstruction (`/projects/spatial-imaging`, 25%)

- WebGL cannot `readPixels` a `DEPTH_ATTACHMENT`. Render a dedicated pass that writes **linear optical-axis depth**
  `D(u,v) = z_view` (positive distance along the camera axis, NOT Euclidean ray length) into a FloatType color target.
- **Camera space is OpenGL / Three.js: −Z forward, +Y up.** Back-project directly into it:
  - `x_cam =  ((u − cx) / fx) · D`
  - `y_cam = −((v − cy) / fy) · D`   (v grows downward in image space)
  - `z_cam = −D`
  - `fx = fy = (H / 2) / tan(FOV_v / 2)`, `cx = W/2`, `cy = H/2`, with `K = [[fx,0,cx],[0,fy,cy],[0,0,1]]`.
  - Then `P_world = camera.matrixWorld · P_cam`. Do NOT also apply a CV (+Z fwd, +Y down) flip — that flips twice.
    Document the equivalence to the CV convention in the case study.
- **Calibration validation (budget 1–2 days):** a 4.0 m × 3.0 m plane at d = 5.0 m, plus a 30° tilted plane.
  Report both (a) point-to-plane RMSE in world space and (b) reconstructed spans ΔX, ΔY vs. 4.0 / 3.0 m.
  A fronto-parallel plane alone does not test fx, fy, cx, cy — the span check is mandatory.
- CPU readback first (transparent debugging); GPU vertex-shader reconstruction is optional.
- Reconstruct only the current view/region; reuse `BufferGeometry` buffers; no per-frame allocation.
- Phase order is strict: 1 depth + back-projection → 2 RMSE/span → 3 gimbal + frustum → 4 drone flight (urban).
  Cut-off gate end of Week 6: lock the highest stable phase, add no extra presets if behind.
- Never claim real LiDAR, real drone hardware, GIS loading, or photogrammetric accuracy.

## 4. Project 03 — Articulated Industrial Robotic Arm (`/projects/robotic-arm`, 15%, 1-week cap)

- Hierarchy: Base → Shoulder (θ1) → Upper arm → Elbow (θ2) → Forearm → Wrist (θ3) → End-effector.
- **FK must be verified with a pure-JS homogeneous matrix chain** (`src/math/roboticArmFK.js`, `Float64Array`,
  no Three.js): `T0n = T01 · T12 · … · T(n−1)n`.
- Report the Euclidean error `e = ‖P_FK − P_three‖₂` where `P_three` comes from
  `endEffector.matrixWorld` (after `updateMatrixWorld(true)`), across representative joint configurations.
  Expected magnitude ≈ float32 epsilon (< 1e-5 m). A larger error means the scene graph and the DH/chain disagree.
- Clipping: standard `material.clippingPlanes` with `renderer.localClippingEnabled = true` only — no stencil caps.
- Raycaster picking → concise telemetry HUD (part id, joint angles, simulated diagnostics).

## 5. Documentation & Honesty Standard

- Every case-study page uses the 6 stages: Problem, Objective, Technical Approach, Implementation, Evaluation,
  Limitations.
- Every accuracy/performance number on the site or in reports must come from an actual run of the
  `verify-3d-math` skill or in-browser telemetry (`window.__STELLALAB_TELEMETRY__`). Never invent numbers;
  label placeholders as `—` / "pending measurement".
- Separate implemented features from planned work. Use exact course names only when verified.

## 6. Assets & Deployment (Vercel)

- 3D assets: `.glb` with Draco compression; decoders are self-hosted in `public/draco/` (no CDN).
  `DRACOLoader.setDecoderPath('/draco/')`. Environment maps `.hdr` / `.exr` live in `public/assets/`.
- `vercel.json` rewrites all paths to `/index.html` so deep links and reloads on all 5 routes work.
- Routes are fixed: `/`, `/projects/lightspace`, `/projects/spatial-imaging`, `/projects/robotic-arm`, `/about`.
- Before claiming a change works: `npm run verify:math`, `npm run build`, and check the browser console is clean.

## 7. Git Rules (owner: `stellang1704`)

- Remote: `origin` = `https://github.com/stellang1704/stellalab-dev.git`. Production domain: `stellalab.dev`.
- Default branch `main` is always deployable (Vercel production). Never force-push `main`.
- Feature branches: `feat/p1-lightspace`, `feat/p2-spatial-imaging`, `feat/p3-robotic-arm`, `chore/...`, `docs/...`.
  Merge into `main` only after verify + build pass.
- Conventional Commits with scopes: `feat(lightspace): …`, `feat(spatial-imaging): …`, `feat(robotic-arm): …`,
  `verify(math): …`, `fix(core): …`, `docs(plan): …`, `chore(deploy): …`.
- Never commit `node_modules/`, `dist/`, `.vercel/`, `.env*`, or raw Blender `.blend` / uncompressed bake sources.
  Large binaries (> 50 MB) must not enter Git history.
- Do not commit fabricated measurements. Commits that change math must include the verify output summary in the body.
