import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARM_SPEC,
  ARM_POSES_DEG,
  endEffectorPosition,
  fkError,
  computeJointTelemetry,
  samplePoseTrajectory,
  STATION_CONSTRAINTS,
  solveArmIK,
  snapToBreadboardGrid,
  validateStationPlacement,
} from '../src/math/roboticArmFK.js';

const D2R = Math.PI / 180;

test('ARM_POSES_DEG and analytic poses match exact expected coordinates', () => {
  const home = endEffectorPosition(ARM_POSES_DEG.Home.map((d) => d * D2R));
  assert.ok(fkError(home, [0, 2.42, 0]) <= 1e-12);

  const shoulder90 = endEffectorPosition([0, 90 * D2R, 0, 0]);
  assert.ok(fkError(shoulder90, [-1.87, 0.55, 0]) <= 1e-12);

  // Independent yawed analytic poses (θ0 = +90° about +Y maps −X into +Z)
  const yawShoulder90 = endEffectorPosition([90 * D2R, 90 * D2R, 0, 0]);
  assert.ok(fkError(yawShoulder90, [0, 0.55, 1.87]) <= 1e-12);

  const yawElbow90 = endEffectorPosition([90 * D2R, 0, 90 * D2R, 0]);
  assert.ok(fkError(yawElbow90, [0, 1.45, 0.97]) <= 1e-12);

  for (const key of ['Home', 'Reach', 'Pick', 'Inspect']) {
    assert.equal(ARM_POSES_DEG[key].length, ARM_SPEC.joints.length);
  }
});

test('computeJointTelemetry computes zero lever arm at Home and exact lever arms when horizontal', () => {
  const homeTel = computeJointTelemetry([0, 0, 0, 0]);
  for (const j of homeTel.joints) {
    assert.ok(Math.abs(j.leverArm) <= 1e-12);
    assert.ok(Math.abs(j.loadRatio) <= 1e-12);
    assert.ok(Math.abs(j.staticTorqueNm) <= 1e-12);
    assert.equal(j.travelRatio, 0);
  }

  const horizTel = computeJointTelemetry([0, 90 * D2R, 0, 0]);
  assert.equal(horizTel.joints[0].staticTorqueNm, 0);
  assert.ok(horizTel.joints[1].staticTorqueNm > 0);
  assert.ok(Math.abs(horizTel.joints[1].leverArm - 1.87) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[1].loadRatio - 1.0) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[2].leverArm - 0.97) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[3].leverArm - 0.22) <= 1e-9);
  assert.equal(horizTel.joints[1].travelRatio, 1);
});

test('samplePoseTrajectory returns finite coordinates matching endpoints', () => {
  const from = ARM_POSES_DEG.Home;
  const to = ARM_POSES_DEG.Pick;
  const steps = 36;
  const pts = samplePoseTrajectory(from, to, steps);
  assert.equal(pts.length, (steps + 1) * 3);
  for (let i = 0; i < pts.length; i++) {
    assert.ok(Number.isFinite(pts[i]));
  }
  const pStart = endEffectorPosition(from.map((d) => d * D2R));
  const pEnd = endEffectorPosition(to.map((d) => d * D2R));
  assert.ok(fkError([pts[0], pts[1], pts[2]], pStart) <= 1e-6);
  assert.ok(fkError([pts[steps * 3], pts[steps * 3 + 1], pts[steps * 3 + 2]], pEnd) <= 1e-6);
});

test('solveArmIK round-trips canonical poses and reachable breadboard targets within 1e-6 m', () => {
  for (const key of ['Reach', 'Pick', 'Inspect']) {
    const target = endEffectorPosition(ARM_POSES_DEG[key].map((d) => d * D2R));
    const res = solveArmIK(target, { referenceDeg: ARM_POSES_DEG[key] });
    assert.equal(res.reachable, true);
    assert.ok(res.positionError <= 1e-6);
    assert.ok(fkError(endEffectorPosition(res.anglesDeg.map((d) => d * D2R)), target) <= 1e-6);
  }
  const [sx, sz] = snapToBreadboardGrid(1.12, -0.78);
  assert.ok(Math.abs(sx - 1.05) <= 1e-9 && Math.abs(sz - -0.75) <= 1e-9);
  const custom = solveArmIK([sx, 0.85, sz]);
  assert.equal(custom.reachable, true);
  assert.ok(custom.positionError <= 1e-6);
});

test('validateStationPlacement rejects too_close, out_of_reach corners, and station overlap', () => {
  const others = { Pick: [-0.75, 0.16, -1.2] };
  assert.equal(validateStationPlacement('Reach', [0.3, 0.8, 0.2], others).reason, 'too_close');
  assert.equal(validateStationPlacement('Reach', [1.65, 0.8, 1.45], others).reason, 'out_of_reach');
  assert.equal(validateStationPlacement('Reach', [-0.75, 0.8, -1.2], others).reason, 'overlap');
  assert.equal(validateStationPlacement('Reach', [1.05, 0.8, 0.75], others).valid, true);
  assert.equal(STATION_CONSTRAINTS.gridPitch, 0.15);
});
