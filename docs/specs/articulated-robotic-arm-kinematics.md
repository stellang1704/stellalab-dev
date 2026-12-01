# Specification: Rebuilt Robotic Arm and Workcell (Pillar 03)

This revision replaces the first arm specification, which remains in the git history. Dimensions are metres. Web coordinates are Y up; the Blender sources are Z up, with `web (x, y, z) = Blender (x, z, -y)`.

## Problem Statement

Pillar 03 ships an arm and workcell whose parts float or intersect, hide no believable mechanism and use props that do not read as what their labels say. Both models have been rebuilt, but their dimensions differ from the ones the route is built on, so the new files cannot be dropped in: forward kinematics, inverse kinematics, collision checks, station placement and the page text all depend on the old numbers.

## Solution

Ship the new arm and workcell together with matching kinematics, collision model, station mounting, materials and page content, in one release.

## User Stories

1. As a visitor, I see the arm in a working pose above a station when the page opens, in either theme.
2. As a visitor, I can open the covers and see motors, shafts, gears and wiring, with the kinematic vectors drawn over the cutaway and the driven gears turning with the joints.
3. As a visitor, I can click the arm, with the covers open or closed, and read the joint telemetry for that link.
4. As a visitor, I can drag a station with grid snap on or off, and its clamp always screws into a real tapped hole.
5. As a visitor, I am told that the internals are illustrative and not an engineering design.

## Implementation Decisions

### 1. Kinematics

| Joint | Offset (x, y, z) | Axis | Limits |
|---|---|---|---|
| Base yaw | 0, 0.20, 0 | Y | ±360° |
| Shoulder | 0.30, 0.39, 0 | Z | ±90° |
| Elbow | 0, 0.73, 0 | Z | ±135° |
| Wrist | 0, 0.86, 0 | Z | ±120° |
| Tool centre point | 0, 0.58, 0 | | |

- The shoulder sits 0.30 behind the yaw axis. At yaw 0 the arm reaches towards -X.
- Zero pose places the tool centre point at `(0.30, 2.76, 0)`. A shoulder pitch of +90° gives `(-1.87, 0.59, 0)` and -90° gives `(2.47, 0.59, 0)`.
- Inverse kinematics accounts for the shoulder setback and solves both the forward and the backward-reaching configurations. It returns the base angle nearest the current one, as on a collaborative robot with a full turn either way.
- A grasp may use any tool angle from straight down to horizontal; a tool pointing above the horizon would come in from below. The planner takes the pose and path that arrive soonest.
- With the gripper exactly vertical at 0.3 height, the reachable radius ends near 1.26 forwards and 1.86 backwards.
- `Home` stays the zero pose, reached at whichever whole turn of the base is nearest. The route opens in a separate working pose above a station.

### 2. Collision model

- Rebuild the checks around the real geometry: the upper arm sits 0.20 to one side of the forearm plane, a deeply folded elbow can reach the rotating column, the base lugs reach a radius of 0.43, and station pedestals and clamps have new sizes. The four base anchor bolts sit at (±0.30, ±0.20), on tapped holes.
- A single centre line per link is not enough for this arm.
- Only the jaws may touch the station being gripped or left, and only its payload: never the column or deck under it. Open jaws still avoid the Inspect probe's stylus on the way in.

### 3. Table, stations and clamps

- Table 4.0 × 4.0, floor at y = -0.74, tapped holes every 0.10 up to ±1.80, gripper-down reach ring at radius 1.85.
- Station placement: grid snap to cell centres (`n × 0.10 + 0.05`), drag bounds ±1.75, base keep-out radius 0.55, maximum radius 1.85, minimum spacing 0.30. A spot where the station would stop the upright arm from turning all the way round it is rejected too.
- Default grasp points, low, middle and tall: `Pick` (Gauge) `(0.05, 0.25, 0.95)`, `Reach` (Optics) `(-0.85, 0.80, -0.75)`, `Inspect` (Sensor) `(0.75, 1.45, -0.65)`. Taller columns are stouter and carry a middle collar; the head and platform on top (radius 0.064) are the same on all three.
- Payloads: 80 mm gauge block, 75 mm lens module, 63 mm touch probe.
- Each station carries a clamping fork that turns about the station axis; its screw slides along the fork. Rule, evaluated in the Blender ground plane `(x, -z)`: among the tapped holes between 0.108 and 0.178 from the station axis, pick the one whose direction is closest to straight outwards from the arm axis, breaking ties by distance. The fork turns to that direction and the screw moves to that distance.

### 4. Gripper and gear drives

- Jaw inner half gap ranges from 0.014 (rest) to 0.086. With `s = half gap - 0.014`, `Gripper_L` moves `+s` along Z, `Gripper_R` moves `-s`, and `Gear_J3_GripperPinion` turns `s / 0.01275` rad about Y.
- Other pinions turn `drive_ratio × joint angle` about `drive_axis`, read from the node extras `drive_joint`, `drive_ratio` and `drive_axis` in the GLB.
- Replace the hard-coded gear drive table and the gripper gap derived from bounding boxes.

### 5. Assets

| File | Triangle budget | Draw call budget |
|---|---|---|
| `public/models/robotic/robotic_arm.glb` | 250,000 | 35 |
| `public/models/robotic/workcell.glb` | 60,000 | 30 |

- Combined transfer size of the two files: at most 5 MB.
- Arm nodes: `Part_*` pivots; `Shell_*_Body`, `Shell_*_Cover`, `Core_*` and `Core_*_Cover` meshes; `Gear_*` pinions; `Gripper_L`, `Gripper_R`. Opening the covers hides every node ending in `_Cover`.
- Arm materials: `M_Shell`, `M_Metal` and `M_Fixed` (both vertex coloured), `M_Tool_Shell`, `M_Tool_Jaw`, with one baked ambient occlusion atlas. Try a 1024 or WebP atlas and keep it if no difference is visible.
- Workcell nodes: `Workcell_Root`, `Table_*`, `Station_Reach`, `Station_Pick`, `Station_Inspect`, with each clamp and clamp screw kept as separate nodes. Meshes are otherwise merged per station and material. The tabletop uses a repeating hole tile with a normal map and a separate ruler atlas.

### 6. Appearance and interface

- Dark theme: silver shell with dark mechanical parts. Light theme: graphite shell with satin steel mechanical parts. The studio environment has enough contrast for them to read as metal, and the wiring is shaded as polished copper without adding draw calls.
- The opening view is computed from the window and the panel: the arm and the three stations centred below the header and beside the panel, with room overhead for moves between them. Shadow bounds, fog and the reach ring follow the table.
- New cutaway toggle, covers closed on entry: hide the covers, show the removed shells as glass with a bright silhouette and drawn creases, and draw the kinematic vectors. Every joint point stays in the one plane that holds the chain, with the shoulder, elbow and wrist axes drawn through it. The base yaw point is drawn higher on its own axis, at the opening in the turntable, so that its segment runs along the column. The kinematic overlay shows only while the covers are open.
- The vectors and the trajectory trail are drawn over the arm, but the table and the stations still hide them.
- The cutaway replaces the X-Ray view. Remove its toggle, the ghost shader and every mention of it in the page text, the home card and the README.
- Click-to-inspect skips hidden covers. Meshes are merged, so a click highlights the whole link with a violet glow towards its edges and names it in plain words, with that joint's telemetry. The panel scrolls to that table.
- Procedural fallbacks follow the new dimensions and appear only when loading fails, so nothing pops in before the models are ready.

### 7. Page content

- Update every figure in the case study, tooltips and telemetry.
- Limitations section: "Internals are a simplified, illustrative layout: they show where motors, shafts, gears and wiring sit and how the driven gears follow the joints, but they are not an engineering design. Torque, gear ratios, strength, backlash and cable flex are not sized or simulated."
- HUD line while the covers are open: "Illustrative internals, not an engineering design."

## Testing Decisions

- Forward kinematics agrees with Three.js `matrixWorld` within 1e-9 in Node.
- Inverse kinematics hits its target within 1e-5 in both configurations.
- The clamp rule is unit tested against values from the Blender model, given as Blender `(x, y)` → fork angle, screw distance: `(0.05, -0.95)` → -71.6°, 0.1581; `(-0.85, 0.75)` → 161.6°, 0.1581; `(0.75, 0.65)` → 18.4°, 0.1581; `(0.087, -0.923)` → -85.8°, 0.1775.
- Collision: plan motions over many random station layouts, replay them against the real meshes in Blender and find no intersection. Also compare many poses next to a single station, and every grasp pose of the jaws against the pedestals.
- Performance: 60 fps on the development machine; median work per pointer move while dragging a station at most 5 ms.
- `npm test`, `npm run verify:math` and `npm run build` pass; a browser check of every route reports no console errors.
- Browser screenshots of both themes, covers open and closed, are reviewed before merging.

## Delivery

1. One pull request with the kinematics, assets, interface, tests and content (merged).
2. One pull request with the changes from the review of the live release: yaw range, grasp angles, station heights, vectors, cutaway outlines, framing and materials.
3. A follow-up pull request that moves the new Blender build and export scripts into `tools/blender` and removes the old ones. Until it lands, `npm run build:robotic` must not be run: it regenerates the old models.

## Out of Scope

- Rigid-body dynamics, cable flex simulation and additional degrees of freedom.
- Optimisation for low-end devices.
- Torque, strength or gear sizing of the internals.
