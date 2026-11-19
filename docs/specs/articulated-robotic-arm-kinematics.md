# Specification: Articulated Robotic Arm, Kinematic Vector Overlay & Optical Metrology Digital Twin (Pillar 03 — Robotic Arm)

## Problem Statement

In the current Pillar 03 (`Articulated Industrial Robotic Arm`) scaffold, the mathematical forward-kinematics engine (`src/math/roboticArmFK.js`) accurately chains 4×4 column-major homogeneous transforms ($T_{0n} = T_{01} \cdot T_{12} \cdot T_{23} \cdot T_{34} \cdot T_{4,\text{ee}}$) in 64-bit floating point and verifies them against Three.js's scene graph (`endEffector.matrixWorld`) with sub-nanometer precision ($e = \|\mathbf{P}_{\text{FK}} - \mathbf{P}_{\text{three}}\|_2 \le 10^{-9}\text{ m}$). However, several visual, structural, and interactive shortcomings keep the current scene at a rough prototype stage:

1. **Primitive Placeholder Geometry & Flat Lighting:** The arm is currently assembled from basic cylinders, boxes, and torus rings on a bare grey circle without a studio environment map (`PMREMGenerator`), lacking the realistic dark-anodized aluminum, machined gear steel, polished chrome ball bearings, and copper motor windings of a production industrial digital twin.
2. **Clipping Plane Slices Both Outer Shell and Internal Gears Simultaneously:** Because both `shell` and `gearMat` share `clippingPlanes: [clipPlane]`, dragging the **Clipping plane X** slider cuts through the internal gears as well as the housing, rather than peeling back the outer armor shell (`Shell_*`) to reveal intact internal harmonic drives, bearings, shafts, and copper stator coils (`Gear_*` / `Core_*`).
3. **Invisible Intermediate Kinematic Matrices (`frames[0..3]`):** Although `forwardKinematics()` computes the full world transform $T_{0i}$ for every joint, the 3D viewport only displays a tiny green sphere at the tip. Evaluators cannot visually trace the **Glowing Violet Kinematic Skeleton Vector Chain (`#826DF6`)**, joint pivot axes, angular deflection arcs ($\theta_0..\theta_3$), **Emerald End-Effector 3D Coordinate Triad (`#7ee787`) + Gimbal Rings**, or the **Sweeping 3D End-Effector Trajectory Arc**.
4. **No Physical Optical Metrology Workcell Targets for Poses:** Clicking the **`Reach`**, **`Pick`**, or **`Inspect`** pose presets moves the arm into empty air above a plain floor, with no **Optical Breadboard Metrology Table** or **Calibration Cube Pedestals** at the target coordinates (`P_FK`) and no gripper jaw actuation (`Gripper_L` / `Gripper_R`).
5. **Simulated ASCII-Seeded Part Telemetry & No 3D Selection Highlight:** Clicking a component with the raycaster produces no 3D visual highlight on the selected mesh and displays arbitrary ASCII-hash numbers (`Temp (simulated)`, `Load (simulated)`) instead of real geometric quantities derived from the forward-kinematics chain (such as world joint coordinates $\mathbf{P}_i$, normalized joint travel %, and horizontal **Kinematic Lever Arm $L_{\perp, i}$ / Static Moment Load**).

## Solution

Upgrade Pillar 03 into a **Studio-Lit Industrial Robotic Arm & Optical Breadboard Digital Twin** matching the reference visual direction, combining **Real-Time Studio PBR Metal Reflections**, **Selective Outer-Shell Cutaway (`Shell_*` vs. `Gear_*`/`Core_*`)**, **Glowing Kinematic Vector & Trajectory Overlays**, **Optical Breadboard Target Stations**, and a **Zero-UV Blender `.glb` Auto-Rigging Pipeline**:

1. **Studio-Lit Dark-Anodized PBR Aesthetic & Optical Breadboard Metrology Table:**
   - Generate a procedural **Studio Softbox Environment Map (`PMREMGenerator` / `RoomEnvironment` + 3-point rim/key lighting)** so dark-anodized aluminum (`#1c1f26`), machined gear steel (`#383d48`), polished bearing chrome (`#d0d7e2`), and internal copper coils (`#c87a48`) exhibit realistic specular highlights along beveled edges as the arm rotates in real time.
   - Mount the robotic arm on a precision **Optical Breadboard Metrology Table** (dark anodized M6 threaded hole grid surface, engraved millimeter edge rulers, and a dashed violet `#826df6` workspace envelope ring) set against a deep dark-slate infinite grid floor (`#0a0c10`).
   - Place **Calibration Cube Pedestals** (machined stainless-steel posts holding target cubes etched with optical crosshairs) at the exact mathematical end-effector world coordinates $\mathbf{P}_{\text{FK}}$ of the canonical poses (**`Reach`**, **`Pick`**, **`Inspect`**), and animate the dual **Gripper Jaws (`Gripper_L`, `Gripper_R`)** so they open slightly during transit and close cleanly around the calibration target upon arrival.

2. **Glowing Kinematic Skeleton Vector Chain (`#826DF6`) & Emerald End-Effector Gizmo (`#7ee787`):**
   - Use the pure-JS `forwardKinematics(thetasRad)` output (`{ T0n, frames }`) to render a live X-ray kinematic overlay (visible through the arm housing with `depthTest: false` / on-top rendering):
     - **Violet Kinematic Vector Chain (`#826df6`):** Glowing pivot nodes at each joint center $\mathbf{P}_0..\mathbf{P}_3$, bone vector lines connecting $\mathbf{P}_0 \to \mathbf{P}_1 \to \mathbf{P}_2 \to \mathbf{P}_3 \to \mathbf{P}_{\text{FK}}$, local rotation axis ticks, and dynamic angular deflection arcs showing each joint's active angle $\theta_i$ relative to its zero reference.
     - **Emerald End-Effector Triad & Gimbal Rings (`#7ee787`):** At $\mathbf{P}_{\text{FK}}$ (`T0n`), render a glowing emerald 3-axis coordinate triad ($X, Y, Z$ arrow vectors oriented by `T0n`), concentric spherical gimbal rings, and a **Sweeping 3D Trajectory Arc Trail** that traces the end-effector's spatial path during slider drags and GSAP pose transitions.
   - Provide HUD toggle buttons (**`Kinematic Vectors`** and **`Trajectory Trail`**, both `.on` by default) so evaluators can inspect the overlaid mathematical skeleton or view the pure mechanical hardware.

3. **Selective Anatomy Shell Cutaway (`Clipping plane X`) & Raycaster Through-Shell Picking:**
   - Partition every arm segment into two material/layer categories:
     - **Outer Armor Housing (`Shell_*`):** Bound to `material.clippingPlanes = [clipPlane]` (`side: THREE.DoubleSide`).
     - **Internal Mechanical Core (`Gear_*`, `Core_*`):** **Not** clipped by `clipPlane` (`clippingPlanes: []`), consisting of internal harmonic drive gears (which counter-rotate proportionally to $\theta_i$), ball-bearing races, drive shafts, and copper motor windings.
   - As the user drags **`Clipping plane X`**, a subtle translucent **Laser Section Plane Frame** sweeps across the arm, peeling away only the `Shell_*` housing to expose the intact, spinning `Gear_*` and `Core_*` internals underneath (exactly like the reference cutaway renders).
   - Enhance the Raycaster so clicking on the arm:
     - Ignores `Shell_*` hits on the clipped-away side (`clipPlane.distanceToPoint(hit.point) < 0`), allowing the user's click ray to pass straight through the cutaway opening and select internal **`Gear_*`** and **`Core_*`** components!
     - Applies a crisp **3D Emissive Selection Highlight** to the clicked component.

4. **Real Kinematic & Lever-Arm Part Telemetry (`computeJointTelemetry`):**
   - Replace the legacy ASCII-seeded fake temperature/load numbers in `#ra-hud` with deterministic geometric and mechanical metrics computed directly from `forwardKinematics()` in `src/math/roboticArmFK.js`:
     - **Selected Component & Joint Frame:** Part name, category (`Outer Shell` vs. `Internal Harmonic Gear` / `Core`), and parent joint ID (`θ₀ Base Yaw` .. `θ₃ Wrist` / `End-Effector`).
     - **Joint World Origin $\mathbf{P}_i = [X_i, Y_i, Z_i]$:** Extracted directly from `frames[i]` (`m[12..14]`).
     - **Active Angle & Travel Utilization:** Current angle $\theta_i$ vs. `limitsDeg` and percentage of mechanical travel.
     - **Horizontal Kinematic Lever Arm ($L_{\perp, i}$) & Static Moment Load:**
       $$L_{\perp, i} = \sqrt{(x_{\text{ee}} - x_i)^2 + (z_{\text{ee}} - z_i)^2}, \qquad \tau_i = F_{\text{payload}} \cdot L_{\perp, i}$$
       Clearly showing `0.000 m (0% load)` in the vertical `Home [0°, 0°, 0°, 0°]` pose and increasing physically as the arm extends horizontally in `Reach` and `Pick`.

5. **Foolproof Zero-UV Blender `.glb` Auto-Attachment Pipeline (`public/models/robotic/`):**
   - Keep the mathematical joint hierarchy (`rootNode → jointNodes[0..3] → endEffector`) 100% constructed from `ARM_SPEC` in code so that $e = \|\mathbf{P}_{\text{FK}} - \mathbf{P}_{\text{three}}\|_2 \le 10^{-9}\text{ m}$ is mathematically guaranteed and immune to floating-point bone drift in external 3D exports.
   - Provide a non-blocking `GLTFLoader` + `DRACOLoader` hook that loads `public/models/robotic/robotic_arm.glb` (and optional `public/models/robotic/workcell.glb`), automatically attaching the artist's 5 visual part groups (`Part_BaseStatic`, `Part_J0_BaseYaw`, `Part_J1_Shoulder`, `Part_J2_Elbow`, `Part_J3_Wrist`) onto the exact `ARM_SPEC` nodes, binding `Shell_*` to `clipPlane`, keeping `Gear_*`/`Core_*` unclipped, animating `Gear_*` and `Gripper_L`/`Gripper_R`, and falling back seamlessly to a detailed built-in procedural CAD model when no `.glb` is present.

## User Stories

1. As a portfolio evaluator opening Pillar 03 (`/robotic-arm`), I want to see a studio-lit dark-anodized industrial robotic arm mounted on a precision Optical Breadboard table, with its internal gears and bearings revealed through a cutaway shell, overlaid with a glowing violet (`#826df6`) kinematic skeleton chain and an emerald (`#7ee787`) 3D end-effector coordinate triad and trajectory arc, so that the synthesis of mechanical CAD engineering and mathematical forward kinematics is immediately striking.
2. As an evaluator dragging any of the 4 joint angle sliders (**`Base yaw (θ0)`**, **`Shoulder (θ1)`**, **`Elbow (θ2)`**, **`Wrist (θ3)`**), I want the 3D robotic arm, internal harmonic gears, violet joint angle arcs, emerald end-effector triad, sweeping 3D trajectory trail, and HUD validation table ($\mathbf{P}_{\text{FK}}$, $\mathbf{P}_{\text{three}}$, and $e = \|\mathbf{P}_{\text{FK}} - \mathbf{P}_{\text{three}}\|_2 \le 10^{-5}\text{ m}$) to update continuously at 60 FPS.
3. As an evaluator clicking the **`Home`**, **`Reach`**, **`Pick`**, and **`Inspect`** preset buttons, I want the arm to transition smoothly via GSAP along a glowing 3D trajectory curve to the exact position of the corresponding **Calibration Cube Pedestal** on the Optical Breadboard table, with the gripper jaws opening during travel and closing gently around the calibration cube target upon arrival.
4. As an evaluator dragging the **`Clipping plane X`** slider across the arm, I want the clipping plane to slice away only the outer armor housing (`Shell_*`) while leaving the internal gears (`Gear_*`), bearings, shafts, and copper motor coils (`Core_*`) completely intact inside the joints, so that I can inspect the internal mechanical transmission just like an engineering cutaway diagram.
5. As an evaluator clicking on any part of the arm in the 3D viewport — including clicking **through** the clipped-away outer shell directly onto an exposed internal harmonic gear or copper stator — I want the clicked part to glow with a 3D selection highlight and the HUD inspection table (`#ra-hud`) to report its parent joint, world coordinates $[X_i, Y_i, Z_i]$ from $T_{0i}$, angle travel %, horizontal kinematic lever arm $L_{\perp, i}$ (`m`), and static moment load (`N·m` / `%`).
6. As an evaluator toggling the **`Kinematic Vectors`** or **`Trajectory Trail`** buttons on the HUD, I want to show or hide the violet X-ray skeleton chain / emerald coordinate triad and the sweeping 3D trajectory arc independently, so that I can examine either the mathematical transform frames or the clean studio-lit mechanical hardware.
7. As a 3D Artist modeling `robotic_arm.glb` and `workcell.glb` in Blender with beveled hard-surface edges and 5 procedural PBR materials (zero UV unwrapping and zero baked textures), I want the code to automatically attach my 5 part groups (`Part_BaseStatic`, `Part_J0_BaseYaw`, `Part_J1_Shoulder`, `Part_J2_Elbow`, `Part_J3_Wrist`) onto the exact `ARM_SPEC` kinematic nodes and classify `Shell_*` vs. `Gear_*`/`Core_*` automatically, so that my custom model looks studio-grade and never breaks `verify-3d-math`.
8. As an automated verification runner executing `npm run verify:math` and `npm test`, I want `ARM_SPEC`, `forwardKinematics`, `endEffectorPosition`, `fkError`, and `VALIDATION_CONFIGS_DEG` in `src/math/roboticArmFK.js` and browser telemetry in `window.__STELLALAB_TELEMETRY__.routes['robotic-arm']` to pass 100% of numerical checks ($e \le 10^{-9}\text{ m}$ in Node, $e \le 10^{-5}\text{ m}$ in browser) with zero console or WebGL errors.

## Implementation Decisions

- **Pure Math Module Extensions (`src/math/roboticArmFK.js`):**
  - Preserve `ARM_SPEC`, `jointTransform`, `forwardKinematics`, `endEffectorPosition`, `fkError`, and `VALIDATION_CONFIGS_DEG` unchanged so `verify-3d-math` requires zero modifications.
  - Export canonical `ARM_POSES_DEG = Object.freeze({ Home: [0, 0, 0, 0], Reach: [35, 55, 30, 20], Pick: [-60, 70, 60, 40], Inspect: [90, -25, -70, 60] })`.
  - Add a pure helper `computeJointTelemetry(thetasRad, spec = ARM_SPEC)` that runs `forwardKinematics(thetasRad, spec)` and returns for every joint $i \in \{0..3\}$ plus the end-effector:
    - `id`, `name`, `axis`, `angleDeg`, `limitsDeg`
    - `travelRatio`: $|\theta_{i,\text{deg}}| / \max(|\theta_{\min}|, |\theta_{\max}|) \in [0, 1]$
    - `position`: $[x_i, y_i, z_i]$ extracted via `getTranslation(frames[i])`
    - `leverArm`: horizontal planar distance from joint $i$ to the end-effector $\mathbf{P}_{\text{FK}}$:
      $$L_{\perp, i} = \text{hypot}(x_{\text{ee}} - x_i, \; z_{\text{ee}} - z_i)$$
    - `maxReachFromJoint`: theoretical maximum horizontal reach from joint $i$ to the tip ($\sum_{k > i} \text{offset}_{k, y}$)
    - `loadRatio`: $\min(1, L_{\perp, i} / \text{maxReachFromJoint})$
    - `staticTorqueNm`: $F_{\text{nominal}} \cdot L_{\perp, i}$ (using a nominal optical probe head payload weight $F_{\text{nominal}} = 24.5\text{ N}$, i.e., $2.5\text{ kg} \times 9.81\text{ m/s}^2$).
  - Add a pure helper `samplePoseTrajectory(fromDeg, toDeg, steps = 36, spec = ARM_SPEC)` that interpolates joint angles across `steps` intervals and returns a flat `Float32Array((steps + 1) * 3)` of 3D end-effector points $\mathbf{P}_{\text{FK}}(t)$ for rendering the exact kinematic trajectory curve between any two configurations.

- **Studio Environment & 5-Material Real-Time PBR Library (`RoboticArmRoute.js`):**
  - Generate an internal studio reflection environment using `THREE.PMREMGenerator` and `RoomEnvironment` (from `three/addons/environments/RoomEnvironment.js`), giving all metallic surfaces crisp specular reflections without loading external `.hdr` files.
  - Define 5 canonical PBR materials matching the reference renders:
    1. **Dark Anodized Aluminum (`Shell_*` default):** `color: 0x1e222a`, `metalness: 0.76`, `roughness: 0.40`, `clippingPlanes: [clipPlane]`, `side: THREE.DoubleSide`.
    2. **Machined Gear Steel (`Gear_*`):** `color: 0x3b404c`, `metalness: 0.88`, `roughness: 0.28`, `clippingPlanes: []` (unclipped).
    3. **Polished Bearing Chrome (`Core_*` bearings/shafts/calibration cubes):** `color: 0xd2d9e4`, `metalness: 0.96`, `roughness: 0.16`, `clippingPlanes: []` (unclipped).
    4. **Internal Stator Copper (`Core_*` motor windings):** `color: 0xc87a48`, `metalness: 0.90`, `roughness: 0.24`, `clippingPlanes: []` (unclipped).
    5. **Optical Breadboard Matte Black (`Table`):** `color: 0x14171d`, `metalness: 0.65`, `roughness: 0.48`.

- **Selective Outer-Shell Cutaway (`Clipping plane X`):**
  - Default `Clipping plane X` to a partially cutaway position (e.g., `0.00 m` or provide a quick preset/slider range `[-0.8, 0.8]` where `0.8` = `off` and `0.0` slices down the symmetry plane to immediately showcase the internal gears like the reference renders, or keep default `0.02 m` / `0.8 m` configurable on the slider).
  - *Note on Raycaster compatibility:* Only meshes tagged `userData.isShell === true` receive `clippingPlanes: [clipPlane]`. In the Raycaster `pointerdown` handler, a hit is valid if `!hit.object.userData.isShell || clipPlane.distanceToPoint(hit.point) >= 0`. This allows clicking directly onto unclipped `Gear_*` and `Core_*` meshes that sit on the clipped side of the shell!

- **Glowing Kinematic Skeleton Overlay (`#826DF6`) & Emerald End-Effector Gizmo (`#7ee787`):**
  - Render a dedicated overlay group `kinematicOverlay` (`renderOrder = 10`, materials with `depthTest: false`, `transparent: true`):
    - **Violet Skeleton Chain (`#826df6`):** Connects $\mathbf{P}_{\text{base}} \to \mathbf{P}_0 \to \mathbf{P}_1 \to \mathbf{P}_2 \to \mathbf{P}_3 \to \mathbf{P}_{\text{FK}}$ using positions from `forwardKinematics().frames` and `T0n`, plus circular joint pivot badges, axis crosshairs, and dynamic angle sector arcs at each joint.
    - **Emerald End-Effector Triad & Gimbal (`#7ee787`):** Positioned and oriented directly by the pure-JS `T0n` matrix (`matrixAutoUpdate = false`, `matrix.fromArray(T0n)`), featuring $X, Y, Z$ axis arrows with arrowheads, 3 orthogonal gimbal circles, and a glowing core point at $\mathbf{P}_{\text{FK}}$.
    - **3D Trajectory Arc (`trajectoryLine`):** A glowing gradient curve (`#7ee787` to `#826df6`) updated either via `samplePoseTrajectory(fromAngles, targetAngles, 48)` when clicking a pose preset, or as a rolling 64-point live ring buffer when dragging joint sliders manually.

- **Optical Breadboard Table & Calibration Cube Stations:**
  - Build a detailed **Optical Breadboard Table** below the arm base (`Y <= 0`), featuring an M6 grid of dark countersunk holes, ruler tick markings around the perimeter, and a dashed violet reach-envelope circle on the tabletop.
  - Place **Calibration Cube Pedestals** at the exact `[X, Y, Z]` coordinates of the active poses (`Reach: [-1.3900, 1.0746, 0.9733]`, `Pick: [-0.7292, 0.1591, -1.2631]`, `Inspect: [0.0000, 1.4805, -1.2537]`), so that whenever the arm arrives at `Reach`, `Pick`, or `Inspect`, the emerald end-effector triad locks directly onto the center of that pedestal's calibration cube and the gripper jaws (`Gripper_L`, `Gripper_R`) close gently around it.

## Testing Decisions

- **Philosophy:** Test all kinematic, lever-arm, and trajectory calculations at the highest pure-JS seam (`src/math/roboticArmFK.js`) using `node --test`, while verifying Three.js matrix agreement via `npm run verify:math`.
- **Primary Seam Under Test (`src/math/roboticArmFK.js` → `tests/roboticArmFK.test.js`):**
  1. **Homogeneous Forward Kinematics & Analytic Poses (`forwardKinematics`, `endEffectorPosition`, `fkError`):**
     - Verify zero pose `[0, 0, 0, 0]` places the end-effector at `[0, 2.42, 0]` (`Σ offsets`) with `fkError === 0`.
     - Verify `90°` shoulder tilt places the end-effector at `[-1.87, 0.55, 0]` within `1e-12 m`.
     - Verify all `ARM_POSES_DEG` (`Home`, `Reach`, `Pick`, `Inspect`) match their exact expected 3D coordinates.
  2. **Joint Telemetry & Kinematic Lever Arm (`computeJointTelemetry`):**
     - Verify in `Home [0, 0, 0, 0]` pose, every joint has horizontal lever arm `leverArm === 0`, `loadRatio === 0`, and `staticTorqueNm === 0`.
     - Verify when the arm extends horizontally (e.g., `Shoulder = 90°, Elbow = 0°, Wrist = 0°`), `leverArm` for the Shoulder joint equals `0.90 + 0.75 + 0.22 = 1.87 m` (`loadRatio === 1.0`), `leverArm` for the Elbow joint equals `0.75 + 0.22 = 0.97 m`, and `leverArm` for the Wrist joint equals `0.22 m`.
     - Verify `travelRatio` scales accurately between `0` at `0°` and `1` at `limitsDeg`.
  3. **Kinematic Trajectory Sampling (`samplePoseTrajectory`):**
     - Verify `samplePoseTrajectory(fromDeg, toDeg, steps)` returns `(steps + 1) * 3` finite coordinates whose start point equals `endEffectorPosition(fromRad)` and whose end point equals `endEffectorPosition(toRad)` within `1e-6 m`.
- **Prior Art:** `tests/loader.test.js` (`node --test`) and `.agents/skills/verify-3d-math/scripts/verify-math.mjs`.

## Out of Scope

- Inverse kinematics (IK) solver, rigid-body physics collision simulation, or dynamic inertia tensor integration.
- Stencil-buffer solid cross-section capping (the selective outer-shell cutaway is designed specifically so open `Shell_*` walls reveal the solid 3D `Gear_*` and `Core_*` parts inside).

## Further Notes

### ✅ Checklist 1: Pre-Build & Code Implementation Verification Gate (For Agent & User Before Shipping Code)

Before marking the code implementation complete, verify every item below:
- [ ] **Automated Math Verification (`npm run verify:math` & `npm test`):** All `P01`, `P02`, and `P03` checks in `verify-math.mjs` (`e = ‖P_FK − P_three‖₂ ≤ 1e-9 m`) and all unit tests in `tests/roboticArmFK.test.js` pass with `0 failed`.
- [ ] **Studio PBR & Optical Breadboard Table:** `RoomEnvironment` PMREM studio reflections are active; the arm sits on a dark-anodized Optical Breadboard table with M6 grid detailing, ruler markings, dashed violet envelope ring, and calibration cube pedestals at `Reach`, `Pick`, and `Inspect`.
- [ ] **Selective Shell Cutaway (`Clipping plane X`):** Dragging `Clipping plane X` slices only `Shell_*` outer housing meshes while leaving internal `Gear_*` and `Core_*` meshes completely intact and visible inside the joints.
- [ ] **Through-Shell Raycaster Picking & Real Kinematic HUD:** Clicking an exposed internal gear through the clipped shell opening highlights that gear in 3D and displays its true parent joint world coordinates $[X_i, Y_i, Z_i]$, angle travel %, horizontal lever arm $L_{\perp, i}$ (`m`), and static moment load (`N·m` / `%`) in `#ra-hud`.
- [ ] **Glowing Violet Skeleton (`#826DF6`) & Emerald End-Effector Gizmo (`#7ee787`):** Renders the X-ray violet kinematic vector chain + joint angle arcs across `frames[0..3]`, the emerald coordinate triad + gimbal rings at `T0n`, and the sweeping 3D trajectory arc trail, with working HUD toggle buttons (`Kinematic Vectors`, `Trajectory Trail`).

---

### 🎨 Checklist 2: Blender Modeling, Outliner Hierarchy, 5-Material PBR Recipe & `.glb` Export Checklist (`public/models/robotic/`)

When you model the custom **Articulated Robotic Arm (`robotic_arm.glb`)** and **Optical Breadboard Table (`workcell.glb`)** in Blender to match the two studio reference renders, follow this checklist:

#### A. Zero-UV, Zero-Bake Studio Metal Workflow
- [ ] **No UV Unwrapping or Texture Baking Required:** Do **not** bake lightmaps or unwrap UVs. All metallic reflections come from the real-time Three.js Studio Softbox `PMREMGenerator` environment interacting with your 3D geometry normals.
- [ ] **Use Bevel Modifiers on Hard Edges:** Add a subtle **Bevel (`1.5 mm – 3 mm`, `2–3 segments`, `Harden Normals` ON)** to all outer housing edges, gear teeth rims, and bracket chamfers. Those beveled edges are what catch the crisp white/violet rim highlights seen in the reference renders!
- [ ] **Assign the 5 Plain Blender PBR Materials (By Name):**
  1. `Mat_Anodized_Black`: Outer arm housing & breadboard plate (`Base Color: #1C1F26`, `Metallic: 0.76`, `Roughness: 0.40`)
  2. `Mat_Gear_Steel`: Internal spur & harmonic gears (`Base Color: #383D48`, `Metallic: 0.88`, `Roughness: 0.28`)
  3. `Mat_Bearing_Chrome`: Ball bearing rings, internal drive shafts & calibration cubes (`Base Color: #D2D9E4`, `Metallic: 0.96`, `Roughness: 0.16`)
  4. `Mat_Coil_Copper`: Internal motor stator windings & copper busbars (`Base Color: #C87A48`, `Metallic: 0.90`, `Roughness: 0.24`)
  5. `Mat_Rubber_Dark`: Internal cable conduits & seals (`Base Color: #111215`, `Metallic: 0.10`, `Roughness: 0.75`)

#### B. Exact 5-Segment Heights & Pivot Origins in Zero Pose (`Home [0°, 0°, 0°, 0°]`)

Model the arm standing **straight up vertically** from the tabletop datum `(0, 0, 0)` to `2.42 m` total height (`1 unit = 1 meter`). Create **5 Empty (`Plain Axes`) parents** placed at these exact vertical heights:

| Empty Parent Name in Blender | Exact Pivot Origin `(X, Y, Z)` in Blender (`+Z Up`) | Vertical Span (`From → To`) | Segment Length | Kinematic Role & Rotation Axis |
| :--- | :--- | :--- | :--- | :--- |
| **`Part_BaseStatic`** | **`(0.00, 0.00, 0.00)`** | `0.00 m → 0.20 m` | **`0.20 m`** | Fixed base flange bolted to the Optical Breadboard table |
| **`Part_J0_BaseYaw`** | **`(0.00, 0.00, 0.20)`** | `0.20 m → 0.55 m` | **`0.35 m`** | Turntable Yaw ($\theta_0$): rotates horizontally around vertical axis (`Y` in Three.js / `Z` in Blender) |
| **`Part_J1_Shoulder`** | **`(0.00, 0.00, 0.55)`** | `0.55 m → 1.45 m` | **`0.90 m`** | Shoulder ($\theta_1$) + Upper Arm link (`90 cm`): pitches around horizontal axis (`Z` in Three.js / `-Y` in Blender) |
| **`Part_J2_Elbow`** | **`(0.00, 0.00, 1.45)`** | `1.45 m → 2.20 m` | **`0.75 m`** | Elbow ($\theta_2$) + Forearm link (`75 cm`): pitches around horizontal axis (`Z` in Three.js / `-Y` in Blender) |
| **`Part_J3_Wrist`** | **`(0.00, 0.00, 2.20)`** | `2.20 m → 2.42 m` | **`0.22 m`** | Wrist ($\theta_3$) + Parallel Gripper / Optical Probe tip reaching exactly **`2.42 m`** at the jaw center |

> [!IMPORTANT]
> **Why your `.glb` will NEVER fail `verify-3d-math`:** When `RoboticArmRoute.js` loads `public/models/robotic/robotic_arm.glb`, it attaches each `Part_*` group directly to the mathematical `ARM_SPEC` node (`jointNodes[0..3]`), converting world-space or local-space coordinates automatically so $e = \|\mathbf{P}_{\text{FK}} - \mathbf{P}_{\text{three}}\|_2$ stays $\le 10^{-9}\text{ m}$!

#### C. Outliner Tree & `Shell_*` vs. `Gear_*` / `Core_*` Cutaway Prefixes

Inside each `Part_*` parent, prefix every mesh with `Shell_`, `Gear_`, `Core_`, or `Gripper_` so the selective cutaway plane and animations work automatically:

```text
Scene Collection (public/models/robotic/robotic_arm.glb)
├── Part_BaseStatic          (Empty at 0, 0, 0 — span 0.00m → 0.20m)
│   ├── Shell_Base_Housing   (Sliced open by Clipping Plane X)
│   └── Core_Base_Bearing    (NEVER sliced — remains intact inside cutaway!)
│
├── Part_J0_BaseYaw          (Empty at 0, 0, 0.20m — span 0.20m → 0.55m)
│   ├── Shell_J0_Turntable   (Sliced open by Clipping Plane X)
│   ├── Gear_J0_Drive        (NEVER sliced — auto-rotates with θ0)
│   └── Core_J0_MotorBox     (NEVER sliced — rear servo block & copper coils)
│
├── Part_J1_Shoulder         (Empty at 0, 0, 0.55m — span 0.55m → 1.45m)
│   ├── Shell_J1_OuterArm    (Sliced open by Clipping Plane X)
│   ├── Gear_J1_Harmonic     (NEVER sliced — exposed large shoulder gear train)
│   └── Core_J1_Bearings     (NEVER sliced — ball bearings, central shaft & copper wires)
│
├── Part_J2_Elbow            (Empty at 0, 0, 1.45m — span 1.45m → 2.20m)
│   ├── Shell_J2_Forearm     (Sliced open by Clipping Plane X)
│   ├── Gear_J2_Harmonic     (NEVER sliced — exposed elbow gear train)
│   └── Core_J2_DriveShaft   (NEVER sliced — internal coaxial shaft, bearings & copper coils)
│
└── Part_J3_Wrist            (Empty at 0, 0, 2.20m — span 2.20m → 2.42m tip)
    ├── Shell_J3_WristBody   (Sliced open by Clipping Plane X)
    ├── Gear_J3_WristGear    (NEVER sliced — exposed wrist gear)
    ├── Core_J3_GripperMount (NEVER sliced — gripper actuator block)
    ├── Gripper_L            (Left parallel jaw finger — tip reaches 2.42m; auto-opens/closes)
    └── Gripper_R            (Right parallel jaw finger — tip reaches 2.42m; auto-opens/closes)
```

> [!TIP]
> **Tip for Modeling the Cutaway Look from Reference Images 1 & 2:**
> - Model the outer housing (`Shell_*`) as a **closed, solid-walled casing with wall thickness (`~1.5 cm` via Blender's `Solidify Modifier`)** completely enclosing the gears (`Gear_*`) and bearings/shafts (`Core_*`).
> - When `Clipping plane X` is set to `0.00 m` in Three.js, it will slice away the front half (`+X`) of `Shell_*`, naturally exposing the full cross-section wall of the housing and the complete 3D gears, ball bearings, and copper coils inside — **identical to Reference Images 1 & 2**, while also letting the user slide the cut plane back and forth interactively!

#### D. Optical Breadboard Table & Calibration Cube Pedestal Coordinates (`public/models/robotic/workcell.glb`)
- The code builds the Optical Breadboard table and places the 3 Calibration Cube pedestals automatically, or you can export a custom `public/models/robotic/workcell.glb` centered at `(0, 0, 0)` (tabletop surface at `Y = 0`).
- Exact Calibration Cube Center Coordinates (`P_FK` where the gripper tip locks on):
  1. **`Station_Reach` (`Reach [35°, 55°, 30°, 20°]`):**
     - Three.js `(X, Y, Z)`: **`[-1.3900, +1.0746, +0.9733] m`**
     - Blender `(X, Y, Z)`: **`[-1.3900, -0.9733, +1.0746] m`**
  2. **`Station_Pick` (`Pick [-60°, 70°, 60°, 40°]`):**
     - Three.js `(X, Y, Z)`: **`[-0.7292, +0.1591, -1.2631] m`**
     - Blender `(X, Y, Z)`: **`[-0.7292, +1.2631, +0.1591] m`** *(Ideal primary tabletop pedestal right on the Optical Breadboard!)*
  3. **`Station_Inspect` (`Inspect [90°, -25°, -70°, 60°]`):**
     - Three.js `(X, Y, Z)`: **`[0.0000, +1.4805, -1.2537] m`**
     - Blender `(X, Y, Z)`: **`[0.0000, +1.2537, +1.4805] m`**
- **Export Settings (Blender → `glTF 2.0 (.glb)`):**
  - `Transform → +Y Up`: **ON**.
  - `Data → Mesh → Apply Modifiers`: **ON**, `Normals`: **ON**.
  - `Compression → Draco`: **ON**.
