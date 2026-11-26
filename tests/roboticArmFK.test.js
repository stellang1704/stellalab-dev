import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARM_SPEC,
  ARM_POSES_DEG,
  endEffectorPosition,
  fkError,
  computeJointTelemetry,
  samplePoseTrajectory,
} from '../src/math/roboticArmFK.js';

const D2R = Math.PI / 180;

test('ARM_POSES_DEG and analytic poses match exact expected coordinates', () => {
  const home = endEffectorPosition(ARM_POSES_DEG.Home.map((d) => d * D2R));
  assert.ok(fkError(home, [0, 2.42, 0]) <= 1e-12);

  const shoulder90 = endEffectorPosition([0, 90 * D2R, 0, 0]);
  assert.ok(fkError(shoulder90, [-1.87, 0.55, 0]) <= 1e-12);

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
