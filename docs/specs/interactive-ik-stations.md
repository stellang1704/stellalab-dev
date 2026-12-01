# Specification: Interactive Breadboard Stations, Analytic 4-DOF IK & Placement Guardrails (Pillar 03 — Robotic Arm)

> The dimensions, grid pitch, bounds, spacing and reach limits below are superseded by [the rebuilt arm and workcell specification](articulated-robotic-arm-kinematics.md) once it ships.

## Problem Statement

Currently, Project 03 (`Articulated Industrial Robotic Arm`) only evaluates **Forward Kinematics (FK)** against four fixed preset poses (`Home`, `Reach`, `Pick`, `Inspect`) paired with static calibration pedestals (`Station_Reach`, `Station_Pick`, `Station_Inspect`). Because the stations cannot be repositioned in the browser, visitors cannot directly observe how moving a target across the optical breadboard changes the arm's joint configuration, horizontal lever arm `L_⊥,i`, and static moment load `τ_i`, nor can they test physical workspace boundaries (base collision keep-out vs. outer `1.87 m` reach envelope at the four corners of the breadboard).

## Solution

Extend Pillar 03 with a **Closed-Loop Analytic 4-DOF Inverse Kinematics (`solveArmIK`)** engine, **Interactive Station Dragging** with a **`Grid Snap` (`ON`/`OFF`)** toggle, and **Real-Time Placement Boundary Warnings**:

1. **Analytic 4-DOF Inverse Kinematics (`src/math/roboticArmFK.js`):**
   - Add a pure-JS Float64 closed-form IK solver `solveArmIK(targetXYZ, options)` for `ARM_SPEC` (`θ0` base yaw + planar 3-link `θ1, θ2, θ3` within `limitsDeg`).
   - Return `{ reachable, reason, anglesDeg, pFK, positionError }` where `reason` identifies `'ok'`, `'too_close'`, `'out_of_reach'`, or `'joint_limit'`.
   - Maintain `e = ‖P_FK(θ_IK) − targetXYZ‖₂ ≤ 10⁻⁶ m` for all reachable targets.

2. **Interactive Station Repositioning & `Grid Snap` Toggle (`src/routes/RoboticArmRoute.js`):**
   - Allow pointer-dragging `Station_Reach`, `Station_Pick`, and `Station_Inspect` across the optical breadboard tabletop (`Y = 0` datum) while preserving each station's vertical payload height (`Y_target`).
   - Temporarily disable `OrbitControls` while actively dragging a station, and highlight the active station footprint with a live status ring (violet/emerald when valid, red/amber when invalid).
   - Add a **`Grid Snap`** HUD toggle button (default **`ON`**):
     - **`ON`:** Snaps `(X, Z)` to the nearest M6 tapped hole on the `0.15 m` optical breadboard matrix (`X ∈ [-1.65, 1.65] m`, `Z ∈ [-1.45, 1.45] m`).
     - **`OFF`:** Allows continuous free-form placement anywhere within the breadboard perimeter.
   - Add a **`Reset Stations`** HUD button to restore all three stations and `Reach / Pick / Inspect` poses to their canonical defaults.

3. **Placement Boundary Warnings & Keep-Out Guardrails:**
   - Validate every candidate `(X, Z)` position in real time during drag and display clear visual + HUD warning messages when a placement violates physical constraints:
     - **Base Keep-Out (`r < 0.55 m`):** Warn *"Too close to robot base housing (`r < 0.55 m`)"* — prevents clipping into `Part_BaseStatic`.
     - **Workspace Envelope / Corner Limit (`r > 1.87 m` or `solveArmIK().reachable === false`, e.g., near the 4 breadboard corners):** Warn *"Outside arm reach (`> 1.87 m` envelope or joint limit)"* — shows red indicator ring and prevents invalid target lock.
     - **Station Overlap (`dist < 0.25 m` to another station):** Warn *"Too close to another station (`< 0.25 m`)"* — prevents overlapping pedestal flanges.
   - If the user releases a station on an invalid spot, smoothly revert it to its last valid position (or clamp to the nearest valid hole) while keeping the warning briefly visible on the HUD.

4. **Closed-Loop Pose & Torque Telemetry Synchronization:**
   - Clicking **`Reach`**, **`Pick`**, or **`Inspect`** (or dropping the currently active station on a new valid hole) runs `solveArmIK` against that station's current world position, animates the arm smoothly to the solved `(θ0..θ3)` angles, updates the sweeping trajectory trail, and recalculates live `P_FK`, lever arm `L_⊥,i`, and static torque `τ_i (N·m)`.

## User Stories

1. As a visitor inspecting the robotic arm, I want to drag any of the 3 calibration stations across the optical breadboard and see the arm automatically solve IK to reach the new target, so that I can observe how reach distance changes joint angles, lever arms `L_⊥,i`, and static torque `τ_i`.
2. As a user mimicking real optical lab mounting, I want **`Grid Snap`** enabled by default so stations snap cleanly to the `0.15 m` M6 breadboard hole grid, with an option to toggle **`Grid Snap: OFF`** for continuous free placement.
3. As a user dragging a station too close to the robot base (`< 0.55 m`), into another station (`< 0.25 m`), or out toward the 4 corners of the breadboard beyond the `1.87 m` reach ring, I want immediate visual and HUD boundary warnings so I understand the physical workspace limits of the 4-DOF manipulator.
4. As a user who has rearranged the stations, I want a **`Reset Stations`** button to snap all pedestals back to their canonical `P_FK` calibration positions.

## Implementation Decisions

- **Pure-JS Closed-Form IK (`ponytail`):** Because `J1`, `J2`, and `J3` all rotate around local `Z` in the vertical plane selected by `J0` (`Y`-yaw), a 4-DOF analytic solver avoids iterative Jacobian loops, runs in microseconds per drag frame, and keeps `src/math/roboticArmFK.js` dependency-free for `node --test`.
- **Single-Source Constraints:** `STATION_CONSTRAINTS` (`minBaseRadius: 0.55`, `maxReachRadius: 1.87`, `minStationSpacing: 0.25`, `gridPitch: 0.15`, `tableBounds`) lives in `src/math/roboticArmFK.js` so both unit tests and `RoboticArmRoute.js` share identical validation rules.
- **GLB Compatibility:** `workcell.glb` already groups each station under `Station_Reach`, `Station_Pick`, and `Station_Inspect`, so dragging works identically for both the Blender `.glb` workcell and the procedural fallback.

## Testing & Acceptance Criteria

- **Unit Tests (`tests/`):**
  - `solveArmIK` round-trips `endEffectorPosition(solveArmIK(p).anglesDeg)` within `≤ 1e-6 m` across all canonical poses and sampled breadboard grid points.
  - Placement validator rejects `r < 0.55 m` (`too_close`), `r > 1.87 m` / 4 table corners (`out_of_reach`), and overlapping stations (`overlap`).
- **Existing Gates:** `npm test`, `npm run verify:math`, and `npm run build` pass with zero regressions.
