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
  IK_TEST_TARGETS,
  IK_UNREACHABLE_TARGETS,
  ikResidual,
  ikValidation,
  snapToBreadboardGrid,
  validateStationPlacement,
  isPoseSafe,
  planSafeTrajectory,
  planSafePath,
  smoothMotion,
  computeGripHalfWidth,
  GRIP_HALF_GAP,
  STATION_DEFAULTS,
  NOMINAL_PAYLOAD_N,
  clampJointSweep,
  planStationPose,
  armPoints,
  forwardKinematics,
  gripperPathLength,
  motionTiming,
  MOTION_LIMITS,
  VALIDATION_CONFIGS_DEG,
} from '../src/math/roboticArmFK.js';

const D2R = Math.PI / 180;

test('ARM_POSES_DEG and analytic poses match exact expected coordinates', () => {
  const home = endEffectorPosition(ARM_POSES_DEG.Home.map((d) => d * D2R));
  assert.ok(fkError(home, [0.3, 2.76, 0]) <= 1e-12);

  const shoulder90 = endEffectorPosition([0, 90 * D2R, 0, 0]);
  assert.ok(fkError(shoulder90, [-1.87, 0.59, 0]) <= 1e-12);

  // The setback shoulder reaches 0.6 m further behind than in front.
  const shoulderBack = endEffectorPosition([0, -90 * D2R, 0, 0]);
  assert.ok(fkError(shoulderBack, [2.47, 0.59, 0]) <= 1e-12);

  // Independent yawed analytic poses (θ0 = +90° about +Y maps −X into +Z)
  const yawShoulder90 = endEffectorPosition([90 * D2R, 90 * D2R, 0, 0]);
  assert.ok(fkError(yawShoulder90, [0, 0.59, 1.87]) <= 1e-12);

  const yawElbow90 = endEffectorPosition([90 * D2R, 0, 90 * D2R, 0]);
  assert.ok(fkError(yawElbow90, [0, 1.32, 1.14]) <= 1e-12);

  for (const key of ['Home', 'Reach', 'Pick', 'Inspect']) {
    assert.equal(ARM_POSES_DEG[key].length, ARM_SPEC.joints.length);
  }
});

test('computeJointTelemetry computes zero pitch lever arms at Home and exact lever arms when horizontal', () => {
  const homeTel = computeJointTelemetry([0, 0, 0, 0]);
  // Upright, the gripper still sits the shoulder setback away from the vertical yaw axis.
  assert.ok(Math.abs(homeTel.joints[0].leverArm - 0.3) <= 1e-12);
  assert.equal(homeTel.joints[0].staticTorqueNm, 0);
  for (const j of homeTel.joints.slice(1)) {
    assert.ok(Math.abs(j.leverArm) <= 1e-12);
    assert.ok(Math.abs(j.loadRatio) <= 1e-12);
    assert.ok(Math.abs(j.staticTorqueNm) <= 1e-12);
    assert.equal(j.travelRatio, 0);
  }

  const horizTel = computeJointTelemetry([0, 90 * D2R, 0, 0]);
  assert.equal(horizTel.joints[0].staticTorqueNm, 0);
  assert.ok(horizTel.joints[1].staticTorqueNm > 0);
  assert.ok(Math.abs(horizTel.joints[1].leverArm - 2.17) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[1].loadRatio - 1.0) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[2].leverArm - 1.44) <= 1e-9);
  assert.ok(Math.abs(horizTel.joints[3].leverArm - 0.58) <= 1e-9);
  assert.equal(horizTel.joints[1].travelRatio, 1);
  // Behind the setback shoulder is the yaw axis's longest reach, so it reads as full load.
  assert.ok(Math.abs(computeJointTelemetry([0, -90 * D2R, 0, 0]).joints[0].loadRatio - 1) <= 1e-9);
});

test('static moments equal the gradient of the payload potential energy', () => {
  // Independent of the cross-product formula: U = F · height of the gripper, and |τ_i| = |∂U/∂θ_i|.
  for (const config of [...VALIDATION_CONFIGS_DEG, [93, 33, 65, 82], [-300, -80, 120, -110]]) {
    const angles = config.map((d) => d * D2R);
    computeJointTelemetry(angles).joints.forEach((joint, i) => {
      const height = (offset) => endEffectorPosition(angles.map((a, k) => (k === i ? a + offset : a)))[1];
      const gradient = Math.abs((height(1e-6) - height(-1e-6)) / 2e-6) * NOMINAL_PAYLOAD_N;
      assert.ok(Math.abs(gradient - joint.staticTorqueNm) <= 1e-6, `${config} joint ${i}: ${gradient} != ${joint.staticTorqueNm}`);
      assert.ok(joint.leverArm <= joint.maxReachFromJoint + 1e-9);
    });
  }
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

test('solveArmIK round-trips canonical poses and reachable breadboard targets within 1e-9 m', () => {
  for (const key of ['Reach', 'Pick', 'Inspect']) {
    const target = endEffectorPosition(ARM_POSES_DEG[key].map((d) => d * D2R));
    const res = solveArmIK(target, { referenceDeg: ARM_POSES_DEG[key] });
    assert.equal(res.reachable, true);
    assert.ok(res.positionError <= 1e-9);
    assert.ok(fkError(endEffectorPosition(res.anglesDeg.map((d) => d * D2R)), target) <= 1e-9);
  }
  const [sx, sz] = snapToBreadboardGrid(1.12, -0.78);
  assert.ok(Math.abs(sx - 1.15) <= 1e-9 && Math.abs(sz - -0.75) <= 1e-9);
  for (const [v, snapped] of [[5, 1.75], [-5, -1.75], [0.001, 0.05], [-0.001, -0.05]]) {
    assert.ok(Math.abs(snapToBreadboardGrid(v, 0)[0] - snapped) <= 1e-9);
  }
  const custom = solveArmIK([sx, 0.85, sz]);
  assert.equal(custom.reachable, true);
  assert.ok(custom.positionError <= 1e-9);
});

test('solveArmIK hits targets with both the forward and the backward-reaching configuration', () => {
  let bothSides = 0;
  for (let r = 0.55; r <= 1.85; r += 0.13) {
    for (let bearing = -170; bearing <= 170; bearing += 34) {
      for (const y of [0.3, 0.5, 0.65]) {
        const target = [r * Math.cos(bearing * D2R), y, r * Math.sin(bearing * D2R)];
        const res = solveArmIK(target);
        if (!res.reachable) continue;
        for (const q of res.alternatives) {
          assert.ok(fkError(endEffectorPosition(q.map((d) => d * D2R)), target) <= 1e-5, `${target}`);
        }
        const yaws = res.alternatives.map((q) => q[0]);
        if (Math.max(...yaws) - Math.min(...yaws) > 90) bothSides++;
      }
    }
  }
  assert.ok(bothSides > 20, `only ${bothSides} targets offered both sides`);
});

test('a vertical gripper reaches about 1.26 m forwards and 1.86 m backwards at 0.3 m height', () => {
  // With the base at yaw 0, -X is the forward configuration and +X the backward one.
  const vertical = (x) => {
    const res = solveArmIK([x, 0.3, 0], { referenceDeg: [0, 0, 0, 0] });
    return res.reachable && res.alternatives.some((q) => Math.abs(q[0]) < 1e-6 && Math.abs(Math.abs(q[1] + q[2] + q[3]) - 180) < 1e-6);
  };
  assert.equal(vertical(-1.26), true);
  assert.equal(vertical(-1.27), false);
  assert.equal(vertical(1.86), true);
  assert.equal(vertical(1.87), false);
});

test('validateStationPlacement rejects too_close, out_of_reach corners, and station overlap', () => {
  const others = { Pick: [-0.75, 0.16, -1.2] };
  assert.equal(validateStationPlacement('Reach', [0.3, 0.8, 0.2], others).reason, 'too_close');
  assert.equal(validateStationPlacement('Reach', [1.65, 0.8, 1.45], others).reason, 'out_of_reach');
  assert.equal(validateStationPlacement('Reach', [-0.75, 0.8, -0.95], others).reason, 'overlap');
  assert.equal(validateStationPlacement('Reach', [1.05, 0.8, 0.75], others).valid, true);
  assert.equal(STATION_CONSTRAINTS.gridPitch, 0.1);
});

test('isPoseSafe rejects table, own-body and station collisions', () => {
  assert.equal(isPoseSafe(ARM_POSES_DEG.Home, { stations: DEFAULT_STATIONS }).safe, true);
  assert.equal(isPoseSafe([0, 88, 60, 0]).reason, 'table_collision');
  // Verdicts below were checked against the Blender meshes.
  assert.equal(isPoseSafe([0, 0, 135, 0]).safe, true, 'a folded elbow alone clears the base');
  assert.equal(isPoseSafe([0, 0, 135, 90]).reason, 'self_collision', 'gripper into the rotating column');
  assert.equal(isPoseSafe([41.6, -16, 131.6, 117.4]).reason, 'self_collision', 'jaws into column and upper arm');

  const obstacle = [{ id: 'Pick', pos: endEffectorPosition([0, 45 * D2R, 45 * D2R, 20 * D2R]) }];
  assert.equal(isPoseSafe([0, 45, 45, 20], { stations: obstacle }).reason, 'station_collision');
  const plan = planSafeTrajectory([40, 45, 45, 20], [-40, 45, 45, 20], { stations: obstacle });
  assert.ok(plan.length > 1, 'swings around the obstacle on a curve');
  assert.deepEqual(plan.at(-1), [-40, 45, 45, 20]);

  // Swept slider clamping stops before the table instead of tunnelling through it
  const sweep = clampJointSweep([0, 40, 60, 0], 1, 90);
  assert.equal(sweep.clamped, true);
  assert.ok(sweep.angleDeg < 88);
  assert.equal(isPoseSafe([0, sweep.angleDeg, 60, 0]).safe, true);
});

test('computeGripHalfWidth follows the approach angle within the jaw travel', () => {
  const cube = [0.035, 0.035, 0.035];
  assert.ok(Math.abs(computeGripHalfWidth([0, 0, 0, 0], cube) - 0.035) <= 1e-9);
  assert.ok(Math.abs(computeGripHalfWidth([45, 0, 0, 0], cube) - 0.035 * Math.SQRT2) <= 1e-9);
  assert.equal(computeGripHalfWidth([45, 0, 0, 0], [0.2, 0.2, 0.2]), GRIP_HALF_GAP.max);
  assert.equal(computeGripHalfWidth([0, 0, 0, 0], [0, 0, 0]), GRIP_HALF_GAP.rest);
});

test('only the jaws may touch the target station, and open jaws still avoid the probe stylus', () => {
  for (const station of DEFAULT_STATIONS) {
    const q = solveArmIK(station.pos, { stations: DEFAULT_STATIONS, targetStationId: station.id }).anglesDeg;
    assert.equal(isPoseSafe(q, { stations: DEFAULT_STATIONS, targetStationId: station.id }).safe, true);
    assert.equal(isPoseSafe(q, { stations: DEFAULT_STATIONS }).reason, 'station_collision');
  }
  // Gripper pointing down, 0.14 m above and beside the grasp point: one open jaw would come down on the stylus.
  const q = [23.962, -5.345, 103.826, 21.52];
  const beside = (offset) => {
    const [x, y, z] = endEffectorPosition(q.map((d) => d * D2R));
    const yaw = q[0] * D2R;
    return [x - offset * Math.sin(yaw), y - 0.115, z - offset * Math.cos(yaw)];
  };
  const safe = (id, offset) => isPoseSafe(q, { stations: [{ id, pos: beside(offset) }], targetStationId: id }).safe;
  assert.equal(safe('Inspect', 0), true, 'centred jaws pass either side');
  assert.equal(safe('Inspect', 0.075), false);
  assert.equal(safe('Inspect', -0.075), false);
  assert.equal(safe('Pick', 0.075), true, 'no stylus on the other stations');
});

test('planSafePath departs a gripped station and returns verified legs', () => {
  const a = solveArmIK(STATION_DEFAULTS.Inspect, { stations: DEFAULT_STATIONS, targetStationId: 'Inspect' });
  const b = solveArmIK(STATION_DEFAULTS.Reach, { stations: DEFAULT_STATIONS, targetStationId: 'Reach' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: DEFAULT_STATIONS, targetStationId: 'Reach' });
  assert.ok(legs && legs.length >= 1);
  assert.deepEqual(legs[0].from, a.anglesDeg);
});

test('validateStationPlacement rejects a pedestal dragged into the current arm pose or its turning circle', () => {
  const armDeg = [0, 55, 30, 20];
  const tcp = endEffectorPosition(armDeg.map((d) => d * D2R));
  assert.equal(validateStationPlacement('Pick', [tcp[0], 1.0, tcp[2]], {}, undefined, { armDeg }).reason, 'arm_collision');
  assert.equal(validateStationPlacement('Pick', [-1.2, 0.3, 0.9], {}, undefined, { armDeg }).valid, true);
  // A tall pedestal this close to the base stands inside the circle the upright upper arm turns through.
  assert.equal(validateStationPlacement('Inspect', [0.15, 1.45, 0.55], {}).reason, 'blocks_turn');
  // A low one at the same spot passes under it.
  assert.notEqual(validateStationPlacement('Pick', [0.15, 0.25, 0.55], {}).reason, 'blocks_turn');
});

test('planSafePath lifts above the taller pedestal before descending onto it', () => {
  const opts = { stations: DEFAULT_STATIONS, targetStationId: 'Inspect' };
  const a = solveArmIK(STATION_DEFAULTS.Pick, { stations: DEFAULT_STATIONS, targetStationId: 'Pick' });
  const b = solveArmIK(STATION_DEFAULTS.Inspect, opts);
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, opts);
  assert.ok(legs && legs.length > 1);
  const peak = Math.max(...legs.map((l) => endEffectorPosition(l.to.map((d) => d * D2R))[1]));
  assert.ok(peak >= STATION_DEFAULTS.Inspect[1] + 0.1);
  // Depart (first 3 legs) and descend (last 3 legs) are short vertical moves; transit legs may be smooth curves.
  for (const l of [...legs.slice(0, 3), ...legs.slice(-3)]) assert.ok(Math.max(...l.to.map((v, i) => Math.abs(v - l.from[i]))) <= 30);
  assert.deepEqual(legs.at(-1).to, b.anglesDeg);
});

test('smoothMotion yields a continuous constant-speed profile that stays collision-free', () => {
  const opts = { stations: DEFAULT_STATIONS, targetStationId: ['Inspect', 'Pick'] };
  const a = solveArmIK(STATION_DEFAULTS.Pick, { stations: DEFAULT_STATIONS, targetStationId: 'Pick' });
  const b = solveArmIK(STATION_DEFAULTS.Inspect, { stations: DEFAULT_STATIONS, targetStationId: 'Inspect' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: DEFAULT_STATIONS, targetStationId: 'Inspect' });
  const m = smoothMotion(legs, opts);
  assert.deepEqual(m[0], a.anglesDeg);
  assert.deepEqual(m.at(-1), legs.at(-1).to);
  const steps = m.slice(1).map((q, i) => Math.max(...q.map((v, k) => Math.abs(v - m[i][k]))));
  assert.ok(Math.max(...steps) <= 1.0001);
  const turn = m.slice(2).map((q, i) => Math.max(...q.map((v, k) => Math.abs(v - 2 * m[i + 1][k] + m[i][k]))));
  assert.ok(Math.max(...turn) < 1.5, 'no sharp corners');
  for (const q of m) assert.ok(isPoseSafe(q, opts).safe);
});

test('planSafePath keeps a one-cell nudge of the held station short and low', () => {
  const base = STATION_DEFAULTS.Pick;
  const a = solveArmIK(base, { stations: DEFAULT_STATIONS, targetStationId: 'Pick' });
  for (const dx of [0.1, -0.1]) {
    const moved = [base[0] + dx, base[1], base[2]];
    const after = DEFAULT_STATIONS.map((s) => (s.id === 'Pick' ? { id: 'Pick', pos: moved } : s));
    const opts = { stations: after, targetStationId: 'Pick' };
    const b = solveArmIK(moved, { ...opts, referenceDeg: a.anglesDeg });
    const motion = smoothMotion(planSafePath(a.anglesDeg, b.anglesDeg, opts), opts);
    assert.ok(motion.length - 1 < 80, 'short joint travel');
    const peak = Math.max(...motion.map((q) => endEffectorPosition(q.map((d) => d * D2R))[1]));
    assert.ok(peak < 0.6, 'no tall detour');
  }
});

/** Reproducible layouts of three validly placed, grid-snapped stations. */
function randomLayouts(count, seed) {
  let state = seed;
  const rand = () => ((state = (state * 48271) % 2147483647) / 2147483647);
  const { maxX } = STATION_CONSTRAINTS.tableBounds;
  return Array.from({ length: count }, () => {
    const stations = [];
    while (stations.length < 3) {
      const id = Object.keys(STATION_DEFAULTS)[stations.length];
      const [x, z] = snapToBreadboardGrid((rand() * 2 - 1) * maxX, (rand() * 2 - 1) * maxX);
      const pos = [x, STATION_DEFAULTS[id][1], z];
      const others = Object.fromEntries(stations.map((s) => [s.id, s.pos]));
      if (validateStationPlacement(id, pos, others).valid) stations.push({ id, pos });
    }
    return stations;
  });
}

test('every move over random layouts has a path that stays collision-free between samples', () => {
  for (const [n, st] of randomLayouts(8, 7).entries()) {
    let from = [...ARM_POSES_DEG.Home];
    let held = null;
    for (const pose of ['Reach', 'Pick', 'Inspect', 'Home']) {
      const res = planStationPose(pose, from, st);
      assert.ok(res.motion, `layout ${n}, ${pose}: ${res.message}`);
      const opts = { stations: st, targetStationId: [held, res.targetStationId].filter(Boolean) };
      for (let i = 1; i < res.motion.length; i++) {
        for (let s = 0; s <= 4; s++) {
          const q = res.motion[i - 1].map((v, k) => v + ((res.motion[i][k] - v) * s) / 4);
          assert.equal(isPoseSafe(q, opts).safe, true, `layout ${n}, ${pose}, sample ${i}, step ${s}`);
        }
      }
      from = res.motion.at(-1);
      held = res.targetStationId;
    }
  }
});

test('planSafePath joins its legs end to end and never swings the base the long way round', () => {
  let planned = 0;
  for (const [n, st] of randomLayouts(10, 11).entries()) {
    const from = planStationPose('Reach', [...ARM_POSES_DEG.Home], st).motion.at(-1);
    const opts = { stations: st, targetStationId: 'Inspect' };
    const goal = solveArmIK(st[2].pos, { ...opts, referenceDeg: from }).anglesDeg;
    const legs = planSafePath(from, goal, opts);
    if (!legs) continue;
    planned++;
    for (let i = 1; i < legs.length; i++) assert.deepEqual(legs[i].from, legs[i - 1].to, `layout ${n}: gap before leg ${i}`);
    const motion = smoothMotion(legs, opts);
    const yawTravel = motion.slice(1).reduce((sum, q, i) => sum + Math.abs(q[0] - motion[i][0]), 0);
    assert.ok(yawTravel <= Math.abs(goal[0] - from[0]) + 30, `layout ${n}: yaw travel ${yawTravel.toFixed(0)} deg`);
  }
  assert.ok(planned >= 8, `only ${planned} layouts planned`);
});

test('planStationPose brings the arm back to a reset station without stalling', () => {
  for (const { id } of DEFAULT_STATIONS) {
    const held = planStationPose(id, [...ARM_POSES_DEG.Home], DEFAULT_STATIONS);
    assert.ok(held.motion, `${id}: ${held.message}`);
    const started = performance.now();
    const back = planStationPose(id, held.motion.at(-1), DEFAULT_STATIONS);
    assert.ok(back.motion, `${id}: ${back.message}`);
    assert.equal(back.targetStationId, id);
    // The regression took 13 to 18 s; the budget is generous so slow CI runners do not flake.
    assert.ok(performance.now() - started < 5000, `${id} planning is too slow`);
  }
});

test('unsafe goals fail fast', () => {
  const started = performance.now();
  assert.equal(planSafePath([...ARM_POSES_DEG.Home], [0, 88, 60, 0], { stations: DEFAULT_STATIONS }), null);
  assert.ok(performance.now() - started < 2000, 'unsafe goals are rejected without a search');
});

test('solveArmIK answers with the base turn nearest the current one, within one turn either way', () => {
  const target = STATION_DEFAULTS.Inspect;
  for (const yaw of [-300, -100, 0, 100, 300]) {
    for (const q of solveArmIK(target, { referenceDeg: [yaw, 0, 0, 0] }).alternatives) {
      assert.ok(Math.abs(q[0]) <= 360 && (Math.abs(q[0] - yaw) <= 180 || Math.abs(q[0] - yaw + Math.sign(yaw - q[0]) * 360) > 360 - Math.abs(yaw)), `${q[0]} from ${yaw}`);
      assert.ok(fkError(endEffectorPosition(q.map((d) => d * D2R)), target) <= 1e-5);
    }
  }
});

test('the base takes the short way across the back instead of unwinding past 180 degrees', () => {
  const from = planStationPose('Pick', [...ARM_POSES_DEG.Home], DEFAULT_STATIONS).motion.at(-1);
  const { motion } = planStationPose('Inspect', from, DEFAULT_STATIONS);
  // From Gauge to Sensor the short way crosses 180 degrees; the old stop at 170 forced 232 degrees.
  const travel = motion.slice(1).reduce((sum, q, i) => sum + Math.abs(q[0] - motion[i][0]), 0);
  assert.ok(travel < 150, `base travels ${travel.toFixed(0)} deg`);
  assert.ok(motionTiming(motion).duration < 3.2);
  // Home is reached at whichever whole turn is nearest.
  assert.deepEqual(planStationPose('Home', motion.at(-1), DEFAULT_STATIONS).motion.at(-1), [360, 0, 0, 0]);
});

test('no grasp comes from below, and gripping jaws stay off the column and deck', () => {
  for (const station of DEFAULT_STATIONS) {
    for (const q of solveArmIK(station.pos, { stations: DEFAULT_STATIONS, targetStationId: station.id }).alternatives) {
      assert.ok(Math.abs(q[1] + q[2] + q[3]) >= 90 - 1e-6, `${station.id}: tool above horizontal`);
    }
  }
  // A pose gripping the point 8 cm under the grasp point puts the jaws into the Gauge deck.
  const [x, y, z] = STATION_DEFAULTS.Pick;
  const low = solveArmIK([x, y - 0.08, z]).anglesDeg;
  assert.equal(isPoseSafe(low, { stations: DEFAULT_STATIONS, targetStationId: 'Pick' }).reason, 'station_collision');
});

test('validateStationPlacement rejects a held station dropped onto the arm or hiding another station', () => {
  const others = { Reach: STATION_DEFAULTS.Reach, Pick: STATION_DEFAULTS.Pick };
  const armDeg = planStationPose('Inspect', [...ARM_POSES_DEG.Home], DEFAULT_STATIONS).motion.at(-1);
  // The arm is gripping this station, so its current spot stays valid, but not one under the wrist.
  assert.equal(validateStationPlacement('Inspect', STATION_DEFAULTS.Inspect, others, undefined, { armDeg, held: true }).valid, true);
  const onArm = validateStationPlacement('Inspect', [0.55, 1.45, -0.05], others, undefined, { armDeg, held: true });
  assert.equal(onArm.reason, 'arm_collision');

  const hides = validateStationPlacement('Inspect', [-0.45, 1.45, 0.65], { Pick: [-0.55, 0.25, 0.95] });
  assert.equal(hides.reason, 'blocks_station');
  assert.match(hides.message, /Pick/);
});

const DEFAULT_STATIONS = Object.entries(STATION_DEFAULTS).map(([id, pos]) => ({ id, pos }));

test('armPoints matches the matrix forward kinematics', () => {
  for (const cfg of [...VALIDATION_CONFIGS_DEG, [170, -90, 135, -120]]) {
    const { frames, T0n } = forwardKinematics(cfg.map((d) => d * D2R));
    const expected = [...[1, 2, 3].map((i) => frames[i]), T0n].map((m) => [m[12], m[13], m[14]]);
    armPoints(cfg).forEach((p, i) => assert.ok(fkError(p, expected[i]) <= 1e-12));
  }
});

test('joint sliders can leave a gripped station and still stop before pushing into it', () => {
  for (const { id } of DEFAULT_STATIONS) {
    const held = planStationPose(id, [...ARM_POSES_DEG.Home], DEFAULT_STATIONS).motion.at(-1);
    let blocked = 0;
    ARM_SPEC.joints.forEach((joint, i) => {
      const moved = [-1, 1].map((dir) => {
        const target = Math.max(joint.limitsDeg[0], Math.min(joint.limitsDeg[1], held[i] + dir * 30));
        const res = clampJointSweep(held, i, target, { stations: DEFAULT_STATIONS });
        if (res.clamped) blocked++;
        return Math.abs(res.angleDeg - held[i]);
      });
      assert.ok(Math.max(...moved) >= 5, `${id}: ${joint.id} slider is stuck`);
      // The pose a slider leaves behind must still allow a planned move home.
      for (const dir of [-1, 1]) {
        const q = [...held];
        q[i] = clampJointSweep(held, i, Math.max(joint.limitsDeg[0], Math.min(joint.limitsDeg[1], held[i] + dir * 30)), { stations: DEFAULT_STATIONS }).angleDeg;
        assert.ok(planStationPose('Home', q, DEFAULT_STATIONS).motion, `${id}: no way home after moving ${joint.id}`);
      }
    });
    assert.ok(blocked > 0, `${id}: nothing stops the arm from entering the pedestal`);
  }
});

test('planStationPose takes the short way over the top instead of swinging the base around', () => {
  const st = [{ id: 'Reach', pos: [0.75, 0.5, -0.25] }, { id: 'Pick', pos: [1.15, 0.3, 1.15] }, { id: 'Inspect', pos: [0.65, 0.65, 0.35] }];
  const from = planStationPose('Reach', [...ARM_POSES_DEG.Home], st).motion.at(-1);
  const { motion } = planStationPose('Inspect', from, st);
  assert.ok(motion);
  // The first-feasible planner needs about 3.4 m of gripper travel here.
  const length = gripperPathLength(motion.slice(1).map((to, i) => ({ from: motion[i], ctrl: null, to })), undefined, 1);
  assert.ok(length < 2.2, `gripper travels ${length.toFixed(2)} m`);
  for (const q of motion) assert.ok(isPoseSafe(q, { stations: st, targetStationId: ['Inspect', 'Reach'] }).safe);
});

test('motionTiming caps gripper and joint speed and reaches the same cruise speed on long moves', () => {
  const start = planStationPose('Pick', [...ARM_POSES_DEG.Home], DEFAULT_STATIONS).motion;
  const across = planStationPose('Inspect', start.at(-1), DEFAULT_STATIONS).motion;
  // Wrist-only motion: the gripper barely moves, so the joint limit has to govern.
  const wrist = Array.from({ length: 91 }, (_, i) => [0, 0, 0, i]);
  for (const motion of [start, across, wrist]) {
    const { duration, indexAt } = motionTiming(motion);
    assert.equal(indexAt(0), 0);
    assert.ok(Math.abs(indexAt(duration) - (motion.length - 1)) < 1e-6);
    const dt = 1 / 120;
    let prev = motion[0];
    let topTcp = 0;
    let topJoint = 0;
    for (let t = dt; t < duration; t += dt) {
      const u = indexAt(t);
      const i = Math.min(motion.length - 2, Math.floor(u));
      const q = motion[i].map((v, k) => v + (motion[i + 1][k] - v) * (u - i));
      topTcp = Math.max(topTcp, fkError(armPoints(prev)[3], armPoints(q)[3]) / dt);
      topJoint = Math.max(topJoint, ...q.map((v, k) => Math.abs(v - prev[k]) / dt));
      prev = q;
    }
    assert.ok(topTcp <= MOTION_LIMITS.tcpSpeed * 1.01, `gripper ${topTcp.toFixed(2)} m/s`);
    assert.ok(topJoint <= MOTION_LIMITS.jointSpeed * 1.01, `joint ${topJoint.toFixed(0)} deg/s`);
    if (motion !== wrist) assert.ok(topTcp >= MOTION_LIMITS.tcpSpeed * 0.95 || topJoint >= MOTION_LIMITS.jointSpeed * 0.95, 'cruises at a limit');
  }
  assert.equal(motionTiming([start[0], start[0]]).duration, 0);
});

test('IK residual ‖P − FK(IK(P))‖ stays below 1e-9 m over the fixed target set, both configurations', () => {
  const v = ikValidation();
  assert.equal(v.count, IK_TEST_TARGETS.length);
  assert.ok(v.count > 300 && v.reachable > 300, `${v.reachable}/${v.count} reachable`);
  assert.ok(v.max < 1e-9, `max residual ${v.max}`);
  // the set offers both the forward and the backward-reaching configuration
  const spread = IK_TEST_TARGETS.filter((t) => { const yaws = solveArmIK(t).alternatives?.map((q) => q[0]) ?? []; return yaws.length > 1 && Math.max(...yaws) - Math.min(...yaws) > 90; });
  assert.ok(spread.length > 20, `${spread.length} targets with both sides`);
});

test('ikResidual reports unreachable targets instead of a number', () => {
  for (const t of IK_UNREACHABLE_TARGETS) assert.equal(ikResidual(t), null, `${t}`);
  assert.ok(IK_TEST_TARGETS.some((t) => typeof ikResidual(t) === 'number'));
});
