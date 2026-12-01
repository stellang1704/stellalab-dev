import test from 'node:test';
import assert from 'node:assert/strict';
import { STATION_CONSTRAINTS, STATION_DEFAULTS, snapToBreadboardGrid } from '../src/math/roboticArmFK.js';
import { CLAMP_SLOT, HOLE_EXTENT, clampPlacement } from '../src/math/stationClamp.js';

const R2D = 180 / Math.PI;

test('clampPlacement matches the Blender workcell values', () => {
  // Blender ground plane (x, y) -> fork angle (deg), screw distance (m); web z = -y.
  const cases = [
    [[0.05, -0.95], -71.6, 0.1581],
    [[-0.85, 0.75], 161.6, 0.1581],
    [[0.75, 0.65], 18.4, 0.1581],
    [[0.087, -0.923], -85.8, 0.1775],
  ];
  for (const [[x, y], angle, distance] of cases) {
    const clamp = clampPlacement(x, -y);
    assert.ok(Math.abs(clamp.angle * R2D - angle) <= 0.05, `angle at (${x}, ${y}): ${clamp.angle * R2D}`);
    assert.ok(Math.abs(clamp.distance - distance) <= 5e-5, `distance at (${x}, ${y}): ${clamp.distance}`);
  }
});

test('every placement in bounds screws into a tapped hole without pointing at the arm', () => {
  const { gridPitch, tableBounds, minBaseRadius, maxReachRadius } = STATION_CONSTRAINTS;
  // Deterministic low-discrepancy sweep, plus every snapped cell.
  const free = Array.from({ length: 4000 }, (_, i) => [((i * 0.618034) % 1) * 2 - 1, ((i * 0.754877) % 1) * 2 - 1]
    .map((v) => v * tableBounds.maxX));
  const snapped = [];
  for (let x = tableBounds.minX; x <= tableBounds.maxX; x += gridPitch) {
    for (let z = tableBounds.minZ; z <= tableBounds.maxZ; z += gridPitch) snapped.push(snapToBreadboardGrid(x, z));
  }
  for (const [x, z] of [...free, ...snapped, ...Object.values(STATION_DEFAULTS).map((p) => [p[0], p[2]])]) {
    if (Math.hypot(x, z) < minBaseRadius) continue;
    // A drag can show any spot in bounds, so every one needs a hole; orientation matters only where a drop is valid.
    const { angle, distance, hole } = clampPlacement(x, z);
    assert.ok(distance >= CLAMP_SLOT.min && distance <= CLAMP_SLOT.max);
    for (const h of hole) {
      assert.ok(Math.abs(h / gridPitch - Math.round(h / gridPitch)) <= 1e-9, 'on the hole grid');
      assert.ok(Math.abs(h) <= HOLE_EXTENT + 1e-9, 'on the table');
    }
    // The angle and distance must lead from the station to that same hole.
    assert.ok(Math.hypot(x + distance * Math.cos(angle) - hole[0], z - distance * Math.sin(angle) - hole[1]) <= 1e-9);
    if (Math.hypot(x, z) > maxReachRadius) continue;
    const turn = Math.acos((x * Math.cos(angle) - z * Math.sin(angle)) / Math.hypot(x, z)) * R2D;
    assert.ok(turn <= 109, `fork turns ${turn.toFixed(0)} deg at (${x}, ${z})`);
    assert.ok(Math.hypot(...hole) >= minBaseRadius, 'screw stays clear of the base');
  }
});
