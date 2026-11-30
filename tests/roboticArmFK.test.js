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
  isPoseSafe,
  planSafeTrajectory,
  planSafePath,
  smoothMotion,
  computeGripHalfWidth,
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

test('isPoseSafe rejects table and station pedestal collisions and planSafeTrajectory lifts over obstacles', () => {
  assert.equal(isPoseSafe(ARM_POSES_DEG.Home).safe, true);
  assert.equal(isPoseSafe([0, 88, 60, 0]).reason, 'table_collision');

  const obstacle = [{ id: 'Pick', pos: [-0.9, 1.4, 0] }];
  assert.equal(isPoseSafe([0, 45, 45, 0], { stations: obstacle }).reason, 'station_collision');

  const plan = planSafeTrajectory([35, 55, 30, 20], [-35, 55, 30, 20], { stations: [{ id: 'Mid', pos: [-1.2, 1.5, 0] }] });
  assert.ok(plan.length > 1);
  assert.deepEqual(plan[plan.length - 1], [-35, 55, 30, 20]);

  // Exact object grip half-width adapts to approach angle
  const cube = [0.035, 0.035, 0.035];
  assert.ok(Math.abs(computeGripHalfWidth([0, 0, 0, 0], cube) - 0.035) <= 1e-9);
  assert.ok(Math.abs(computeGripHalfWidth([45, 0, 0, 0], cube) - 0.035 * Math.SQRT2) <= 1e-9);

  // Swept slider clamping stops before obstacle instead of tunneling across
  const sweep = clampJointSweep([0, 40, 60, 0], 1, 90);
  assert.equal(sweep.clamped, true);
  assert.ok(sweep.angleDeg < 88);
  assert.equal(isPoseSafe([0, sweep.angleDeg, 60, 0]).safe, true);
});

test('planSafePath departs a gripped station and returns verified legs', () => {
  const st = [{ id: 'Reach', pos: [-1.2, 1.07, 1.2] }, { id: 'Pick', pos: [1.2, 1.0, 0.9] }, { id: 'Inspect', pos: [0.9, 1.48, 0.0] }];
  const a = solveArmIK(st[2].pos, { stations: st, targetStationId: 'Inspect' });
  const b = solveArmIK(st[0].pos, { stations: st, targetStationId: 'Reach' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: st, targetStationId: 'Reach' });
  assert.ok(legs && legs.length >= 1);
  assert.deepEqual(legs[0].from, a.anglesDeg);
});

test('validateStationPlacement rejects a pedestal dragged into the current arm pose', () => {
  const armDeg = [0, 55, 30, 20];
  const tcp = endEffectorPosition(armDeg.map((d) => (d * Math.PI) / 180));
  const hit = validateStationPlacement('Pick', [tcp[0], 1.0, tcp[2]], {}, undefined, { armDeg });
  assert.equal(hit.reason, 'arm_collision');
  const clear = validateStationPlacement('Pick', [-1.2, 1.0, 0.9], {}, undefined, { armDeg });
  assert.notEqual(clear.reason, 'arm_collision');
});

test('planSafePath lifts above the taller pedestal before descending onto it', () => {
  const st = [{ id: 'Reach', pos: [-1.39, 1.0746, 0.9733] }, { id: 'Pick', pos: [-0.7292, 0.1591, -1.2631] }, { id: 'Inspect', pos: [1.4274, 1.4805, 0.3839] }];
  const a = solveArmIK(st[1].pos, { stations: st, targetStationId: 'Pick' });
  const b = solveArmIK(st[2].pos, { stations: st, targetStationId: 'Inspect' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: st, targetStationId: 'Inspect' });
  assert.ok(legs && legs.length > 1);
  const peak = Math.max(...legs.map((l) => endEffectorPosition(l.to.map((d) => (d * Math.PI) / 180))[1]));
  assert.ok(peak >= 1.4805 + 0.1);
  // Depart (first 3 legs) and descend (last 3 legs) are short vertical moves; transit legs may be smooth curves.
  for (const l of [...legs.slice(0, 3), ...legs.slice(-3)]) assert.ok(Math.max(...l.to.map((v, i) => Math.abs(v - l.from[i]))) <= 30);
  assert.deepEqual(legs.at(-1).to, b.anglesDeg);
});

test('smoothMotion yields a continuous constant-speed profile that stays collision-free', () => {
  const st = [{ id: 'Reach', pos: [-1.39, 1.0746, 0.9733] }, { id: 'Pick', pos: [-0.7292, 0.1591, -1.2631] }, { id: 'Inspect', pos: [1.4274, 1.4805, 0.3839] }];
  const a = solveArmIK(st[1].pos, { stations: st, targetStationId: 'Pick' });
  const b = solveArmIK(st[2].pos, { stations: st, targetStationId: 'Inspect' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: st, targetStationId: 'Inspect' });
  const m = smoothMotion(legs, { stations: st, targetStationId: ['Inspect', 'Pick'] });
  assert.deepEqual(m[0], a.anglesDeg);
  assert.deepEqual(m.at(-1), legs.at(-1).to);
  const steps = m.slice(1).map((q, i) => Math.max(...q.map((v, k) => Math.abs(v - m[i][k]))));
  assert.ok(Math.max(...steps) <= 1.0001);
  const turn = m.slice(2).map((q, i) => Math.max(...q.map((v, k) => Math.abs(v - 2 * m[i + 1][k] + m[i][k]))));
  assert.ok(Math.max(...turn) < 1.5, 'no sharp corners');
  for (const q of m) assert.ok(isPoseSafe(q, { stations: st, targetStationId: ['Inspect', 'Pick'] }).safe);
});

test('planSafePath keeps a one-cell nudge of the held station short and low', () => {
  const base = [-0.7292, 0.1591, -1.2631];
  const others = [{ id: 'Reach', pos: [-1.39, 1.0746, 0.9733] }, { id: 'Inspect', pos: [1.4274, 1.4805, 0.3839] }];
  const before = [{ id: 'Pick', pos: base }, ...others];
  const a = solveArmIK(base, { stations: before, targetStationId: 'Pick' });
  const moved = [base[0] + 0.15, base[1], base[2]];
  const after = [{ id: 'Pick', pos: moved }, ...others];
  const b = solveArmIK(moved, { referenceDeg: a.anglesDeg, stations: after, targetStationId: 'Pick' });
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, { stations: after, targetStationId: 'Pick' });
  const motion = smoothMotion(legs, { stations: after, targetStationId: 'Pick' });
  assert.ok(motion.length - 1 < 80, 'short joint travel');
  const peak = Math.max(...motion.map((q) => endEffectorPosition(q.map((d) => (d * Math.PI) / 180))[1]));
  assert.ok(peak < 0.6, 'no tall detour');
});

// Mirrors RoboticArmRoute: arm parked at station `from`, then sent to station `to`.
function planStationMove(stations, from, to) {
  const pos = (id) => stations.find((s) => s.id === id).pos;
  const a = solveArmIK(pos(from), { referenceDeg: ARM_POSES_DEG.Home, stations, targetStationId: from });
  const b = solveArmIK(pos(to), { referenceDeg: a.anglesDeg, stations, targetStationId: to });
  const opts = { stations, targetStationId: to };
  const legs = planSafePath(a.anglesDeg, b.anglesDeg, opts);
  assert.ok(legs, 'a path exists');
  return { a: a.anglesDeg, b: b.anglesDeg, motion: smoothMotion(legs, opts) };
}

test('planned motions stay collision-free between samples, not only at them', () => {
  const cases = [
    // Cruise arc whose IK nodes were safe but whose joint-space chords clipped the Inspect pedestal
    [[0.3277, 1.0746, 1.1209], [0.5748, 0.1591, -0.7246], [-0.1352, 1.4805, 0.7886]],
    // Joint-space transits that grazed a pedestal between samples
    [[-0.3, 1.0746, -1.05], [-0.7035, 0.1591, 1.623], [-1.038, 1.4805, -0.7571]],
    [[-0.3872, 1.0746, 1.3514], [1.35, 0.1591, -0.9], [-0.479, 1.4805, -0.7999]],
  ];
  for (const [reach, pick, inspect] of cases) {
    const st = [{ id: 'Reach', pos: reach }, { id: 'Pick', pos: pick }, { id: 'Inspect', pos: inspect }];
    const { motion } = planStationMove(st, 'Reach', 'Pick');
    assert.ok(motion, 'a verified motion exists');
    for (let i = 1; i < motion.length; i++) {
      for (let s = 0; s < 10; s++) {
        const q = motion[i - 1].map((v, k) => v + ((motion[i][k] - v) * s) / 10);
        assert.equal(isPoseSafe(q, { stations: st, targetStationId: ['Reach', 'Pick'] }).safe, true, `sample ${i}, step ${s}`);
      }
    }
  }
});

test('planSafePath never swings the base the long way round to follow the cruise arc', () => {
  const cases = [
    ['Pick', [-0.3324, 1.0746, 0.9346], [0.7032, 0.1591, -0.0293], [-1.1561, 1.4805, -1.1333]],
    ['Reach', [0.8423, 1.0746, 0.9683], [0.7345, 0.1591, 1.5178], [-1.5, 1.4805, 0.6]],
    ['Reach', [1.35, 1.0746, -0.3], [0.6, 0.1591, -0.45], [-1.2107, 1.4805, -0.9891]],
  ];
  for (const [from, reach, pick, inspect] of cases) {
    const st = [{ id: 'Reach', pos: reach }, { id: 'Pick', pos: pick }, { id: 'Inspect', pos: inspect }];
    const { a, b, motion } = planStationMove(st, from, 'Inspect');
    const yawTravel = motion.slice(1).reduce((sum, q, i) => sum + Math.abs(q[0] - motion[i][0]), 0);
    assert.ok(yawTravel <= Math.abs(b[0] - a[0]) + 30, `yaw travel ${yawTravel.toFixed(0)} deg`);
  }
});

test('planStationPose brings the arm back to a reset station without stalling', () => {
  const home = [{ id: 'Reach', pos: [-1.39, 1.0746, 0.9733] }, { id: 'Pick', pos: [-0.7292, 0.1591, -1.2631] }, { id: 'Inspect', pos: [1.4274, 1.4805, 0.3839] }];
  for (const { id } of home) {
    const held = planStationPose(id, [...ARM_POSES_DEG.Home], home);
    assert.ok(held.motion, `${id}: ${held.message}`);
    const started = performance.now();
    const back = planStationPose(id, held.motion.at(-1), home);
    assert.ok(back.motion, `${id}: ${back.message}`);
    assert.equal(back.targetStationId, id);
    // The regression took 13 to 18 s; the budget is generous so slow CI runners do not flake.
    assert.ok(performance.now() - started < 5000, `${id} planning is too slow`);
  }
});

test('a dragged station is checked against its own pedestal and unsafe goals fail fast', () => {
  const others = { Reach: [-1.39, 1.0746, 0.9733], Pick: [-0.7292, 0.1591, -1.2631] };
  for (const pos of [[1.5, 1.4805, 0.15], [1.597, 1.4805, 0.214]]) {
    const st = [...Object.entries(others).map(([id, p]) => ({ id, pos: p })), { id: 'Inspect', pos }];
    const opts = { stations: st, targetStationId: 'Inspect' };
    const check = validateStationPlacement('Inspect', pos, others);
    assert.equal(check.valid, true);
    assert.equal(isPoseSafe(check.ik.anglesDeg, opts).safe, true, 'placement pose clears its own pedestal');

    // Ignoring the dragged pedestal picks a goal inside it; the planner used to search 10 to 18 s for a path there.
    const badGoal = solveArmIK(pos, { stations: st.slice(0, 2), targetStationId: 'Inspect' }).anglesDeg;
    assert.equal(isPoseSafe(badGoal, opts).safe, false);
    const started = performance.now();
    assert.equal(planSafePath([...ARM_POSES_DEG.Home], badGoal, opts), null);
    assert.ok(performance.now() - started < 2000, 'unsafe goals are rejected without a search');
  }
});

test('validateStationPlacement rejects a held station dropped onto the arm or hiding another station', () => {
  const others = { Reach: [-1.39, 1.0746, 0.9733], Pick: [-0.7292, 0.1591, -1.2631] };
  const armDeg = [21.8, -55.4, -8.7, -0.9];
  // The arm is gripping this station, so its current spot stays valid, but not one under the arm links.
  const tcp = endEffectorPosition(armDeg.map((d) => d * D2R));
  assert.equal(validateStationPlacement('Inspect', tcp, others, undefined, { armDeg, held: true }).valid, true);
  const onArm = validateStationPlacement('Inspect', [0.9663, 1.4805, -0.3302], others, undefined, { armDeg, held: true });
  assert.equal(onArm.reason, 'arm_collision');

  const hides = validateStationPlacement('Inspect', [-1.2, 1.4805, 0.6], others);
  assert.equal(hides.reason, 'blocks_station');
  assert.match(hides.message, /Reach/);
});

const DEFAULT_STATIONS = [{ id: 'Reach', pos: [-1.39, 1.0746, 0.9733] }, { id: 'Pick', pos: [-0.7292, 0.1591, -1.2631] }, { id: 'Inspect', pos: [1.4274, 1.4805, 0.3839] }];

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
  const st = [{ id: 'Reach', pos: [0.6, 1.075, -0.45] }, { id: 'Pick', pos: [-0.6, 0.159, 1.5] }, { id: 'Inspect', pos: [-1.2, 1.48, -1.05] }];
  const from = planStationPose('Reach', [...ARM_POSES_DEG.Home], st).motion.at(-1);
  const { motion } = planStationPose('Inspect', from, st);
  assert.ok(motion);
  // The first-feasible planner needed about 7 m of gripper travel here.
  const length = gripperPathLength(motion.slice(1).map((to, i) => ({ from: motion[i], ctrl: null, to })), undefined, 1);
  assert.ok(length < 3.5, `gripper travels ${length.toFixed(2)} m`);
  for (const q of motion) assert.ok(isPoseSafe(q, { stations: st, targetStationId: ['Inspect', 'Reach'] }).safe);
});

test('planned legs join end to end, so a cruise arc cannot hide a long jump', () => {
  const layouts = [
    ['Pick', 'Reach', [-0.249, 1.075, -1.251], [-0.356, 0.159, -0.916], [-1.2, 1.48, 0.6]],
    ['Reach', 'Inspect', [0.416, 1.075, 0.467], [-0.6, 0.159, 1.05], [0.75, 1.48, 0.3]],
  ];
  for (const [first, second, reach, pick, inspect] of layouts) {
    const st = [{ id: 'Reach', pos: reach }, { id: 'Pick', pos: pick }, { id: 'Inspect', pos: inspect }];
    const from = planStationPose(first, [...ARM_POSES_DEG.Home], st).motion.at(-1);
    const target = st.find((s) => s.id === second).pos;
    for (const goal of solveArmIK(target, { referenceDeg: from, stations: st, targetStationId: second }).alternatives) {
      const legs = planSafePath(from, goal, { stations: st, targetStationId: second });
      if (!legs) continue;
      for (let i = 1; i < legs.length; i++) assert.deepEqual(legs[i].from, legs[i - 1].to, `${second}: gap before leg ${i}`);
    }
    const { motion } = planStationPose(second, from, st);
    const length = gripperPathLength(motion.slice(1).map((to, i) => ({ from: motion[i], ctrl: null, to })), undefined, 1);
    assert.ok(length < 2.5, `${first}->${second}: gripper travels ${length.toFixed(2)} m`);
  }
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
