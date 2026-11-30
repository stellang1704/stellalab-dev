/**
 * Project 03 — Articulated Industrial Robotic Arm
 * Pure-JS forward kinematics via chained homogeneous transforms:
 *   T0n = T01 · T12 · … · T(n−1)n,   T(i−1)i = Translate(offset_i) · Rot(axis_i, θ_i)
 * This matches THREE.Object3D local matrices (position, then rotation, unit scale), so the
 * scene graph built from ARM_SPEC must reproduce exactly the same end-effector position.
 */
import { identity, multiply, translation, rotationAxis, getTranslation, distance3 } from './mat4.js';

/** Single source of truth for both the pure-JS chain and the Three.js hierarchy (metres). */
export const ARM_SPEC = Object.freeze({
  joints: [
    { name: 'Base yaw (θ0)', id: 'base', axis: 'y', offset: [0, 0.2, 0], limitsDeg: [-170, 170] },
    { name: 'Shoulder (θ1)', id: 'shoulder', axis: 'z', offset: [0, 0.35, 0], limitsDeg: [-90, 90] },
    { name: 'Elbow (θ2)', id: 'elbow', axis: 'z', offset: [0, 0.9, 0], limitsDeg: [-135, 135] },
    { name: 'Wrist (θ3)', id: 'wrist', axis: 'z', offset: [0, 0.75, 0], limitsDeg: [-120, 120] },
  ],
  endEffectorOffset: [0, 0.22, 0],
});

export function jointTransform(joint, thetaRad) {
  return multiply(translation(...joint.offset), rotationAxis(joint.axis, thetaRad));
}

/** Returns { T0n, frames } where frames[i] is the world transform of joint i. */
export function forwardKinematics(thetasRad, spec = ARM_SPEC) {
  let T = identity();
  const frames = [];
  spec.joints.forEach((joint, i) => {
    T = multiply(T, jointTransform(joint, thetasRad[i] ?? 0));
    frames.push(Float64Array.from(T));
  });
  const T0n = multiply(T, translation(...spec.endEffectorOffset));
  return { T0n, frames };
}

export function endEffectorPosition(thetasRad, spec = ARM_SPEC) {
  return getTranslation(forwardKinematics(thetasRad, spec).T0n);
}

/**
 * Computes the projected half-width (metres) of an axis-aligned payload OBB [hx, hy, hz]
 * along the gripper's jaw-closing axis (local +Z of T0n) at the given joint angles (degrees).
 */
export function computeGripHalfWidth(anglesDeg, payloadHalfExtents = [0.035, 0.035, 0.035], spec = ARM_SPEC) {
  const rad = anglesDeg.map((d) => (d ?? 0) * DEG2RAD);
  const { T0n } = forwardKinematics(rad, spec);
  const jx = T0n[8], jy = T0n[9], jz = T0n[10];
  const [hx, hy, hz] = payloadHalfExtents;
  const projected = Math.abs(hx * jx) + Math.abs(hy * jy) + Math.abs(hz * jz);
  return Math.max(0.015, Math.min(0.120, projected));
}

/** e = ‖P_FK − P_three‖₂ */
export function fkError(pFK, pThree) {
  return distance3(pFK, pThree);
}

/** Representative joint configurations (degrees) used for numerical validation. */
export const VALIDATION_CONFIGS_DEG = Object.freeze([
  [0, 0, 0, 0],
  [30, 20, -45, 15],
  [-90, 45, 90, -30],
  [120, -60, 120, 90],
  [-150, 80, -130, -110],
  [45, -30, 60, 0],
]);

/** Canonical studio pose presets (degrees). */
export const ARM_POSES_DEG = Object.freeze({
  Home: Object.freeze([0, 0, 0, 0]),
  Reach: Object.freeze([35, 55, 30, 20]),
  Pick: Object.freeze([-60, 70, 60, 40]),
  Inspect: Object.freeze([90, -25, -70, 60]),
});

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;
const NOMINAL_PAYLOAD_N = 24.5; // 2.5 kg optical probe head * 9.81 m/s^2

/**
 * Computes per-joint world origins, travel ratios, horizontal kinematic lever arms,
 * and static moment loads directly from forwardKinematics(thetasRad).
 */
export function computeJointTelemetry(thetasRad, spec = ARM_SPEC) {
  const { T0n, frames } = forwardKinematics(thetasRad, spec);
  const eePos = getTranslation(T0n);
  const joints = spec.joints.map((joint, i) => {
    const pos = getTranslation(frames[i]);
    const angleDeg = (thetasRad[i] ?? 0) * RAD2DEG;
    const maxLimit = Math.max(Math.abs(joint.limitsDeg[0]), Math.abs(joint.limitsDeg[1]));
    const travelRatio = maxLimit > 0 ? Math.min(1, Math.abs(angleDeg) / maxLimit) : 0;
    const f = frames[i];
    const axisCol = joint.axis === 'x' ? 0 : joint.axis === 'y' ? 4 : 8;
    const ax = f[axisCol];
    const az = f[axisCol + 2];
    const rx = eePos[0] - pos[0];
    const rz = eePos[2] - pos[2];
    const leverArm = Math.hypot(rx, rz);
    // Exact 3D static moment about world joint axis: τ_i = |a_i · (r_i × F)| for F = (0, -NOMINAL_PAYLOAD_N, 0)
    const staticTorqueNm = Math.abs(ax * rz - az * rx) * NOMINAL_PAYLOAD_N;
    const maxReachFromJoint =
      spec.joints.slice(i + 1).reduce((sum, j) => sum + j.offset[1], 0) + spec.endEffectorOffset[1];
    const loadRatio = maxReachFromJoint > 0 ? Math.min(1, leverArm / maxReachFromJoint) : 0;
    return {
      id: joint.id,
      name: joint.name,
      axis: joint.axis,
      angleDeg,
      limitsDeg: joint.limitsDeg,
      travelRatio,
      position: pos,
      leverArm,
      maxReachFromJoint,
      loadRatio,
      staticTorqueNm,
    };
  });
  return {
    joints,
    endEffector: {
      id: 'end-effector',
      name: 'End-Effector',
      position: eePos,
      leverArm: 0,
      loadRatio: 0,
      staticTorqueNm: 0,
    },
  };
}

/**
 * Samples a linear joint-space trajectory between fromDeg and toDeg and returns
 * a flat Float32Array((steps + 1) * 3) of end-effector world coordinates P_FK(t).
 */
export function samplePoseTrajectory(fromDeg, toDeg, steps = 36, spec = ARM_SPEC) {
  const out = new Float32Array((steps + 1) * 3);
  for (let s = 0; s <= steps; s++) {
    const u = steps > 0 ? s / steps : 1;
    const rad = spec.joints.map((_, i) => ((fromDeg[i] ?? 0) + ((toDeg[i] ?? 0) - (fromDeg[i] ?? 0)) * u) * DEG2RAD);
    const p = endEffectorPosition(rad, spec);
    out[s * 3] = p[0];
    out[s * 3 + 1] = p[1];
    out[s * 3 + 2] = p[2];
  }
  return out;
}

/** Breadboard placement constraints shared by IK validation, drag-snap UI, and tests. */
export const STATION_CONSTRAINTS = Object.freeze({
  minBaseRadius: 0.55,
  maxReachRadius: 1.87,
  minStationSpacing: 0.25,
  gridPitch: 0.15,
  tableBounds: Object.freeze({ minX: -1.65, maxX: 1.65, minZ: -1.65, maxZ: 1.65 }),
});

function wrapPi(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function distPointToSegSq(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const abLenSq = abx * abx + aby * aby + abz * abz;
  if (abLenSq < 1e-12) {
    const dx = p[0] - a[0], dy = p[1] - a[1], dz = p[2] - a[2];
    return dx * dx + dy * dy + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / abLenSq));
  const cx = a[0] + abx * t - p[0], cy = a[1] + aby * t - p[1], cz = a[2] + abz * t - p[2];
  return cx * cx + cy * cy + cz * cz;
}

function distSegToSegSq(a0, a1, b0, b1) {
  let minSq = Infinity;
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    const p = [a0[0] + (a1[0] - a0[0]) * u, a0[1] + (a1[1] - a0[1]) * u, a0[2] + (a1[2] - a0[2]) * u];
    minSq = Math.min(minSq, distPointToSegSq(p, b0, b1));
  }
  return minSq;
}

/**
 * World positions of [shoulder, elbow, wrist, gripper] in closed form for the ARM_SPEC layout
 * (yaw about Y, three pitches about Z, links along +Y). Matches forwardKinematics without
 * allocating matrices, which keeps dense collision checking fast.
 */
export function armPoints(anglesDeg, spec = ARM_SPEC) {
  const yaw = (anglesDeg[0] ?? 0) * DEG2RAD;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const links = [spec.joints[2].offset[1], spec.joints[3].offset[1], spec.endEffectorOffset[1]];
  let height = spec.joints[0].offset[1] + spec.joints[1].offset[1];
  let radial = 0;
  let pitch = 0;
  const points = [[0, height, 0]];
  for (let i = 0; i < 3; i++) {
    pitch += (anglesDeg[i + 1] ?? 0) * DEG2RAD;
    radial -= links[i] * Math.sin(pitch);
    height += links[i] * Math.cos(pitch);
    points.push([radial * cos, height, -radial * sin]);
  }
  return points;
}

/**
 * Checks whether a joint configuration (degrees) avoids:
 * 1) Optical breadboard table surface (y >= 0.09 m)
 * 2) Self-collision (forearm/wrist vs base/shoulder column & upper arm)
 * 3) Station pedestals (vertical cylinder clearance for non-target stations)
 */
export function isPoseSafe(anglesDeg, { stations = [], targetStationId = null, spec = ARM_SPEC } = {}) {
  const [j1, j2, j3, tcp] = armPoints(anglesDeg, spec);

  // 1. Table surface clearance (y = 0 breadboard)
  if (j2[1] < 0.12 || j3[1] < 0.10 || tcp[1] < 0.08) {
    return { safe: false, reason: 'table_collision', message: 'Arm links must stay above optical breadboard (y >= 0.08 m)' };
  }

  // 2. Self-collision: forearm/wrist vs base+shoulder column ([0,0,0]->j1), and wrist vs upper arm
  const baseBottom = [0, 0, 0];
  if (distSegToSegSq(j2, tcp, baseBottom, j1) < 0.22 * 0.22) {
    return { safe: false, reason: 'self_collision', message: 'Forearm/wrist collides with base/shoulder column' };
  }
  const upperMid = [(j1[0] + j2[0]) * 0.5, (j1[1] + j2[1]) * 0.5, (j1[2] + j2[2]) * 0.5];
  if (distSegToSegSq(j3, tcp, j1, upperMid) < 0.14 * 0.14) {
    return { safe: false, reason: 'self_collision', message: 'Wrist/gripper collides with upper arm' };
  }

  // 3. Station pedestal cylinder clearance
  const armSegs = [[j1, j2], [j2, j3], [j3, tcp]];
  for (const st of stations) {
    const [sx, sy, sz] = st.pos ?? st;
    const isTarget = Array.isArray(targetStationId) ? targetStationId.includes(st.id) : !!targetStationId && st.id === targetStationId;
    const topY = isTarget ? Math.max(0.05, sy - 0.12) : sy + 0.08;
    const clearR = isTarget ? 0.13 : 0.24;
    for (const [a, b] of armSegs) {
      if (a[1] > topY && b[1] > topY) continue;
      for (let k = 0; k <= 16; k++) {
        const u = k / 16;
        const dx = a[0] + (b[0] - a[0]) * u - sx;
        const py = a[1] + (b[1] - a[1]) * u;
        const dz = a[2] + (b[2] - a[2]) * u - sz;
        if (py <= topY && dx * dx + dz * dz < clearR * clearR) {
          return { safe: false, reason: 'station_collision', message: `Arm collides with ${st.id ?? 'station'} pedestal` };
        }
      }
    }
  }

  return { safe: true, reason: 'ok', message: '' };
}

/** Stations whose full clearance the pose is already inside: the one being gripped, or just left. */
function enclosingStationIds(anglesDeg, stations, spec) {
  return stations
    .filter((s) => isPoseSafe(anglesDeg, { stations: [s], spec }).reason === 'station_collision')
    .map((s) => s.id);
}

/** Stations that get the relaxed clearance while a motion leaves `anglesDeg`. */
function departingStationIds(anglesDeg, stations, spec) {
  const tcp = armPoints(anglesDeg, spec)[3];
  const enclosing = enclosingStationIds(anglesDeg, stations, spec);
  return stations
    .filter((s) => enclosing.includes(s.id) || distance3(s.pos, tcp) < 0.35)
    .map((s) => s.id);
}

/**
 * Sweeps joint `jointIndex` from its current angle in `anglesDeg` toward `targetDeg`
 * in <= 1 deg steps and stops at the last collision-free angle so fast slider drags
 * cannot tunnel across obstacles and get stuck.
 */
export function clampJointSweep(anglesDeg, jointIndex, targetDeg, { stations = [], targetStationId = null, spec = ARM_SPEC } = {}) {
  const start = anglesDeg[jointIndex] ?? 0;
  const delta = targetDeg - start;
  const steps = Math.max(1, Math.ceil(Math.abs(delta)));
  let lastSafe = start;
  const candidate = [...anglesDeg];
  // Without this the arm could not leave a station it is gripping.
  const relaxed = [...[].concat(targetStationId ?? []), ...enclosingStationIds(anglesDeg, stations, spec)];
  for (let s = 1; s <= steps; s++) {
    const a = start + (delta * s) / steps;
    candidate[jointIndex] = a;
    const check = isPoseSafe(candidate, { stations, targetStationId: relaxed, spec });
    if (!check.safe) {
      return { angleDeg: lastSafe, clamped: true, reason: check.reason, message: check.message };
    }
    lastSafe = a;
  }
  return { angleDeg: targetDeg, clamped: false, reason: 'ok', message: '' };
}

/**
 * Evaluates a C-infinity smooth joint-space curve from `fromDeg` through optional `controlDeg` to `toDeg` at u in [0, 1].
 */
export function evalSmoothJoints(fromDeg, toDeg, u, controlDeg = null) {
  if (!controlDeg) {
    return fromDeg.map((a, i) => a + ((toDeg[i] ?? 0) - a) * u);
  }
  const omt = 1 - u;
  return fromDeg.map((a, i) => omt * omt * a + 2 * omt * u * (controlDeg[i] ?? a) + u * u * (toDeg[i] ?? 0));
}

const maxJointDelta = (a, b) => Math.max(...a.map((v, i) => Math.abs((b[i] ?? 0) - v)));

// shortcut: sampled, not continuous, collision check; use swept volumes if sub-0.05 deg grazes ever matter.
const COLLISION_STEP_DEG = 0.05;

/** Checks the joint-space curve between two poses (excluding `fromDeg`) at <= COLLISION_STEP_DEG spacing. */
function isSegmentSafe(fromDeg, toDeg, controlDeg, opts, stepDeg = COLLISION_STEP_DEG) {
  // A quadratic Bezier never moves faster than twice its longest control-polygon edge.
  const span = controlDeg
    ? 2 * Math.max(maxJointDelta(fromDeg, controlDeg), maxJointDelta(controlDeg, toDeg))
    : maxJointDelta(fromDeg, toDeg);
  const n = Math.max(1, Math.ceil(span / stepDeg));
  for (let s = 1; s <= n; s++) {
    if (!isPoseSafe(evalSmoothJoints(fromDeg, toDeg, s / n, controlDeg), opts).safe) return false;
  }
  return true;
}

/**
 * Samples a collision-free smooth joint-space curve and returns { controlDeg, trajectory }.
 */
export function planSafeTrajectory(fromDeg, toDeg, { stations = [], targetStationId = null, spec = ARM_SPEC } = {}) {
  const opts = { stations, targetStationId, spec };
  // Every curve ends at this pose, so an unsafe goal would fail only after a full dense scan of each one.
  if (!isPoseSafe(toDeg, opts).safe) return null;
  const isCurveSafe = (ctrl, dest = toDeg) => {
    // Coarse pass rejects most blocked candidates cheaply before the dense check.
    for (let s = 1; s < 64; s++) {
      if (!isPoseSafe(evalSmoothJoints(fromDeg, dest, s / 64, ctrl), opts).safe) return false;
    }
    return isSegmentSafe(fromDeg, dest, ctrl, opts);
  };

  if (isCurveSafe(null)) return [toDeg];

  // Try high-clearance Bezier apexes over tall pedestals, then alternate yaw wrap if within limits
  const destCandidates = [toDeg];
  const altYaw = toDeg[0] + (toDeg[0] > fromDeg[0] ? -360 : 360);
  const [j0Min, j0Max] = spec.joints[0].limitsDeg;
  if (altYaw >= j0Min && altYaw <= j0Max) {
    destCandidates.push([altYaw, toDeg[1], toDeg[2], toDeg[3]]);
  }

  for (const dest of destCandidates) {
    const midYaw = ((fromDeg[0] ?? 0) + (dest[0] ?? 0)) * 0.5;
    const mid1 = ((fromDeg[1] ?? 0) + (dest[1] ?? 0)) * 0.5;
    const mid2 = ((fromDeg[2] ?? 0) + (dest[2] ?? 0)) * 0.5;
    const mid3 = ((fromDeg[3] ?? 0) + (dest[3] ?? 0)) * 0.5;
    const apexes = [];
    // First try gentle shoulder/elbow lifts from the midpoint so nearby obstacles are cleared
    // with minimal vertical detour instead of swinging all the way up toward Home.
    for (const d1 of [-10, -20, -32]) {
      for (const d2 of [0, -15, -30]) {
        apexes.push([midYaw, mid1 + d1, mid2 + d2, mid3]);
      }
    }
    for (const yaw of [midYaw, 0, fromDeg[0] ?? 0, dest[0] ?? 0]) {
      for (const a1 of [0, 15, 30, 45]) {
        for (const a2 of [-15, -35, -60, -90, 0]) {
          apexes.push([yaw, a1, a2, 0]);
        }
      }
    }
    // Pick the least-motion safe curve; never lean the shoulder backward past its endpoints.
    const j1Floor = Math.min(fromDeg[1] ?? 0, dest[1] ?? 0, 0) - 5;
    const curves = [];
    for (const apex of apexes) {
      const ctrl = fromDeg.map((a, i) => {
        const v = 2 * apex[i] - 0.5 * (a + (dest[i] ?? 0));
        const [lo, hi] = spec.joints[i].limitsDeg;
        return Math.max(lo, Math.min(hi, v));
      });
      let len = 0;
      let prev = fromDeg;
      let ok = true;
      for (let s = 1; s <= 32; s++) {
        const p = evalSmoothJoints(fromDeg, dest, s / 32, ctrl);
        if (p[1] < j1Floor) { ok = false; break; }
        for (let i = 0; i < 4; i++) len += Math.abs(p[i] - prev[i]);
        prev = p;
      }
      if (ok) curves.push({ len, ctrl });
    }
    const best = curves.sort((a, b) => a.len - b.len).find((c) => isCurveSafe(c.ctrl, dest));
    if (best) return [best.ctrl, dest];
  }
  // No verified collision-free path exists: never fall back to an unchecked motion.
  return null;
}

/** Builds the shared parts of one move: vertical depart/descend legs and the transit planners. */
function prepareMove(fromDeg, toDeg, rawOpts = {}) {
  const spec = rawOpts.spec ?? ARM_SPEC;
  const stations = rawOpts.stations ?? [];
  const fk = (deg) => armPoints(deg, spec)[3];
  const tcp0 = fk(fromDeg);
  // Stations near the arm at the start are being "held" (or were just nudged under it):
  // they are exempt while departing and the lift starts from the current TCP position.
  const nearIds = departingStationIds(fromDeg, stations, spec);
  const toSt = rawOpts.targetStationId ? stations.find((s) => s.id === rawOpts.targetStationId) ?? null : null;

  const exempt = new Set(nearIds);
  if (toSt) exempt.add(toSt.id);
  const exemptList = [...exempt];
  const exemptOpt = exemptList.length > 1 ? exemptList : exemptList[0] ?? null;
  const toLeg = (a, plan) => ({ from: a, ctrl: plan.length > 1 ? plan[0] : null, to: plan[plan.length - 1] });

  const findHover = (pos, refDeg) => {
    const r0 = Math.hypot(pos[0], pos[2]);
    const th = Math.atan2(pos[2], pos[0]);
    for (const dy of [0.14, 0.10]) {
      for (const dr of [0, -0.05, -0.10, -0.15]) {
        const r = r0 + dr;
        if (r < 0.55) continue;
        const p = [r * Math.cos(th), pos[1] + dy, r * Math.sin(th)];
        // Hover pose must be safe against all stations (including st itself, above sy + 0.08).
        const ik = solveArmIK(p, { referenceDeg: refDeg, stations, targetStationId: null, spec, goalDeg: refDeg });
        if (ik.reachable && Math.max(...ik.anglesDeg.map((v, i) => Math.abs(v - refDeg[i]))) <= 35) {
          return { p, deg: ik.anglesDeg };
        }
      }
    }
    return null;
  };

  const verticalLegs = (startP, startDeg, endP, endDeg, stId) => {
    const steps = 3;
    const out = [];
    let prev = startDeg;
    for (let k = 1; k <= steps; k++) {
      let q = endDeg;
      if (k < steps) {
        const f = k / steps;
        const p = startP.map((v, i) => v + (endP[i] - v) * f);
        const ik = solveArmIK(p, { referenceDeg: prev, stations, targetStationId: stId, spec, goalDeg: endDeg });
        if (!ik.reachable) return null;
        q = ik.anglesDeg;
      }
      if (!isSegmentSafe(prev, q, null, { stations, targetStationId: stId, spec })) return null;
      out.push({ from: prev, ctrl: null, to: q });
      prev = q;
    }
    return out;
  };

  const planTransit = (qA, qB, transitExempt) => {
    const tOpts = { ...rawOpts, spec, targetStationId: transitExempt };
    if (!isPoseSafe(qB, tOpts).safe) return null;
    const direct = planSafeTrajectory(qA, qB, tOpts);
    if (direct) return [toLeg(qA, direct)];

    const [yawMin, yawMax] = spec.joints[0].limitsDeg;
    const yawEnds = [qB[0]];
    const alt = qB[0] + (qB[0] > qA[0] ? -360 : 360);
    if (alt >= yawMin && alt <= yawMax) yawEnds.push(alt);

    for (const k of [0.35, 0.6, 0.85, 1]) {
      for (const yawEnd of yawEnds) {
        const folded = [1, 2, 3].map((i) => (qA[i] ?? 0) * (1 - k));
        const waypoints = [
          [qA[0], ...folded],
          [yawEnd, ...folded],
          [yawEnd, qB[1], qB[2], qB[3]],
        ];
        const legs = [];
        let cur = qA;
        let ok = true;
        for (const w of waypoints) {
          const plan = planSafeTrajectory(cur, w, tOpts);
          if (!plan) { ok = false; break; }
          const leg = toLeg(cur, plan);
          legs.push(leg);
          cur = leg.to;
        }
        if (ok) return legs;
      }
    }
    return null;
  };

  const hFrom = nearIds.length ? findHover(tcp0, fromDeg) : null;
  const hTo = toSt ? findHover(toSt.pos, toDeg) : null;
  const departLegs = hFrom ? verticalLegs(tcp0, fromDeg, hFrom.p, hFrom.deg, exemptOpt) : null;
  const descendLegs = hTo ? verticalLegs(hTo.p, hTo.deg, fk(toDeg), toDeg, toSt.id) : null;

  // Transit around the base at a constant cruise height: IK samples keep the gripper moving along a
  // short arc (rise, swing, settle) instead of swinging the joints through an arbitrary curve.
  const cartesianTransit = (pA, qA, pB, qB) => {
    const cruiseHeights = [...new Set([
      Math.max(pA[1], pB[1]),
      Math.max(pA[1], pB[1], ...stations.map((s) => s.pos[1] + 0.18)),
    ])];
    for (const H of cruiseHeights) {
      const wps = [pA, [pA[0], H, pA[2]], [pB[0], H, pB[2]], pB];
      // Drop empty segments first, so the final sample of the last real one lands exactly on qB.
      const segments = wps.slice(1).map((b, i) => {
        const a = wps[i];
        const ra = Math.hypot(a[0], a[2]);
        const rb = Math.hypot(b[0], b[2]);
        const ja = Math.atan2(a[2], -a[0]);
        const dt = Math.atan2(b[2], -b[0]) - ja;
        return { a, b, ra, rb, ja, dt, arcLen: Math.hypot(rb - ra, (ra + rb) * 0.5 * dt, b[1] - a[1]) };
      }).filter((seg) => seg.arcLen >= 1e-6);
      const legs = [];
      let prev = qA;
      let ok = true;
      for (let s = 0; s < segments.length && ok; s++) {
        const { a, b, ra, rb, ja, dt, arcLen } = segments[s];
        const n = Math.max(1, Math.ceil(arcLen / 0.1));
        for (let k = 1; k <= n; k++) {
          const last = s === segments.length - 1 && k === n;
          let q = qB;
          if (!last) {
            const f = k / n;
            const r = ra + (rb - ra) * f;
            const t = ja + dt * f;
            const p = [-r * Math.cos(t), a[1] + (b[1] - a[1]) * f, r * Math.sin(t)];
            const ik = solveArmIK(p, { referenceDeg: prev, stations, targetStationId: null, spec, goalDeg: qB });
            if (!ik.reachable) { ok = false; break; }
            q = ik.anglesDeg;
          }
          if (maxJointDelta(prev, q) > 25 || !isSegmentSafe(prev, q, null, { stations, spec })) { ok = false; break; }
          legs.push({ from: prev, ctrl: null, to: q });
          prev = q;
        }
      }
      // When the endpoints sit on different yaw branches the arc can swing the base the long way round.
      const yawTravel = legs.reduce((sum, l) => sum + Math.abs(l.to[0] - l.from[0]), 0);
      if (yawTravel > Math.abs(qB[0] - qA[0]) + 30) ok = false;
      if (ok && legs.length) return legs;
    }
    return null;
  };

  const qStart = departLegs ? hFrom.deg : fromDeg;
  const qEnd = descendLegs ? hTo.deg : toDeg;
  const arc = () => (descendLegs ? cartesianTransit(departLegs ? hFrom.p : tcp0, qStart, hTo.p, qEnd) : null);
  return { nearIds, toSt, departLegs, descendLegs, qStart, qEnd, arc, planTransit, exemptOpt };
}

/**
 * Plans a verified collision-free motion to one pose as a list of legs `{ from, ctrl, to }`.
 * 1. Depart: lift vertically off the starting station (if any) so the gripper clears the object.
 * 2. Transit: cruise arc, smooth joint-space curve, or partial fold toward Home if obstructed,
 *    keeping all pedestals/objects clear.
 * 3. Approach: descend vertically onto the target station (if any) from above.
 * Returns the first path that works, or null when none is found. planShortestMotion compares paths.
 */
export function planSafePath(fromDeg, toDeg, opts = {}) {
  const move = prepareMove(fromDeg, toDeg, opts);
  if ((!move.nearIds.length || move.departLegs) && (!move.toSt || move.descendLegs)) {
    // During transit at hover height, all stations are protected (nothing is exempted).
    const transit = move.arc() || move.planTransit(move.qStart, move.qEnd, null);
    if (transit) {
      return [...(move.departLegs ?? []), ...transit, ...(move.descendLegs ?? [])];
    }
  }

  return move.planTransit(fromDeg, toDeg, move.exemptOpt);
}

/** Straight, single-curve and two-leg transits, including ones that swing over or near the upright pose. */
function transitCandidates(a, b, spec) {
  const clampToLimits = (q) => q.map((v, i) => Math.max(spec.joints[i].limitsDeg[0], Math.min(spec.joints[i].limitsDeg[1], v)));
  const mid = a.map((v, i) => (v + b[i]) / 2);
  const list = [[{ from: a, ctrl: null, to: b }]];
  for (const fold of [0, 0.25, 0.5, 0.75, 1]) {
    for (const bend of [0, -45, 45, -90, 90]) {
      const apex = [mid[0], mid[1] * (1 - fold), mid[2] * (1 - fold) + bend, mid[3] * (1 - fold)];
      list.push([{ from: a, ctrl: clampToLimits(apex.map((v, i) => 2 * v - mid[i])), to: b }]);
    }
  }
  for (const yaw of [a[0], mid[0], b[0]]) {
    for (const shoulder of [-30, -15, 0, 15, 30]) {
      for (const elbow of [-90, -60, -30, 0, 30, 60, 90]) {
        const via = [yaw, shoulder, elbow, 0];
        list.push([{ from: a, ctrl: null, to: via }, { from: via, ctrl: null, to: b }]);
      }
    }
  }
  return list;
}

/** Distance travelled by the gripper (m) along a list of legs. */
export function gripperPathLength(legs, spec = ARM_SPEC, samples = 24) {
  let length = 0;
  for (const leg of legs) {
    let prev = armPoints(leg.from, spec)[3];
    for (let s = 1; s <= samples; s++) {
      const next = armPoints(evalSmoothJoints(leg.from, leg.to, s / samples, leg.ctrl), spec)[3];
      length += distance3(prev, next);
      prev = next;
    }
  }
  return length;
}

const MAX_SMOOTHING_ATTEMPTS = 25;

/**
 * Returns the smoothed motion with the shortest gripper path to any of the `goals` poses, or null.
 * Paths that lift off and approach from above always beat paths that cannot.
 */
// shortcut: best of a fixed candidate family, not a global optimum; add a joint-space search if long moves remain.
export function planShortestMotion(fromDeg, goals, { stations = [], targetStationId = null, spec = ARM_SPEC } = {}) {
  const opts = { stations, targetStationId, spec };
  const candidates = [];
  for (const goal of goals) {
    const move = prepareMove(fromDeg, goal, opts);
    const head = move.departLegs ?? [];
    const tail = move.descendLegs ?? [];
    // An end without its vertical leg has to be reached by the transit itself, with relaxed clearance.
    const relaxed = [
      ...(move.departLegs ? [] : move.nearIds),
      ...(move.toSt && !move.descendLegs ? [move.toSt.id] : []),
    ];
    const skipped = (move.nearIds.length && !move.departLegs ? 1 : 0) + (move.toSt && !move.descendLegs ? 1 : 0);
    const fixed = gripperPathLength([...head, ...tail], spec);
    const arc = move.arc();
    for (const transit of [...transitCandidates(move.qStart, move.qEnd, spec), ...(arc ? [arc] : [])]) {
      const length = fixed + gripperPathLength(transit, spec, arc === transit ? 4 : 24);
      candidates.push({ legs: [...head, ...transit, ...tail], transit, relaxed, skipped, length });
    }
  }
  candidates.sort((a, b) => a.skipped - b.skipped || a.length - b.length);

  let attempts = 0;
  for (const c of candidates) {
    const check = { stations, targetStationId: c.relaxed, spec };
    // Coarse pass first: most blocked candidates fail it, and the dense pass is much more expensive.
    const safe = (step) => c.transit.every((l) => isSegmentSafe(l.from, l.to, l.ctrl, check, step));
    if (!safe(1) || !safe(COLLISION_STEP_DEG)) continue;
    const motion = smoothMotion(c.legs, opts);
    if (motion) return motion;
    if (++attempts >= MAX_SMOOTHING_ATTEMPTS) break;
  }
  // The wider fallback search in planSafePath covers layouts none of the candidates solve.
  for (const goal of goals) {
    const legs = planSafePath(fromDeg, goal, opts);
    const motion = legs && smoothMotion(legs, opts);
    if (motion) return motion;
  }
  return null;
}

/** Speed limits for playing a motion: gripper cruise speed, fastest joint, and ramp-up time. */
export const MOTION_LIMITS = Object.freeze({ tcpSpeed: 1.4, jointSpeed: 100, rampSec: 0.35 });

/**
 * Times a sampled motion so the gripper cruises at `tcpSpeed` unless a joint would exceed `jointSpeed`,
 * ramping linearly at both ends. Returns { duration, indexAt(seconds) } with a fractional sample index.
 */
export function motionTiming(motion, { tcpSpeed, jointSpeed, rampSec } = MOTION_LIMITS, spec = ARM_SPEC) {
  // cum[i] is the time needed to reach sample i at cruise speed.
  const cum = [0];
  let prev = armPoints(motion[0], spec)[3];
  for (let i = 1; i < motion.length; i++) {
    const next = armPoints(motion[i], spec)[3];
    cum.push(cum[i - 1] + Math.max(distance3(prev, next) / tcpSpeed, maxJointDelta(motion[i - 1], motion[i]) / jointSpeed));
    prev = next;
  }
  const last = motion.length - 1;
  const total = cum[last];
  if (total <= 1e-9) return { duration: 0, indexAt: () => last };
  // Short motions never reach cruise speed: the ramps meet at a lower peak.
  const ramp = Math.min(rampSec, Math.sqrt(total * rampSec));
  const peak = ramp / rampSec;
  const duration = total / peak + ramp;
  const indexAt = (seconds) => {
    const t = Math.max(0, Math.min(duration, seconds));
    let s = peak * (t - ramp / 2);
    if (t < ramp) s = (t * t) / (2 * rampSec);
    else if (t > duration - ramp) s = total - (duration - t) ** 2 / (2 * rampSec);
    let lo = 1;
    let hi = last;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < s) lo = m + 1;
      else hi = m;
    }
    const span = cum[lo] - cum[lo - 1];
    return lo - 1 + (span > 0 ? Math.max(0, Math.min(1, (s - cum[lo - 1]) / span)) : 1);
  };
  return { duration, indexAt };
}

/**
 * Turns verified legs into one continuous, evenly sampled joint curve: samples every leg densely,
 * resamples at `stepDeg` of largest-joint travel, then low-pass filters the joint curve (endpoints
 * pinned) so lift, transit and descent blend without corners. The result is re-checked between samples
 * because callers interpolate linearly; unsafe curves are retried with a narrower filter, down to none.
 * Returns an array of joint-angle arrays (degrees), or null when no verified motion exists.
 */
export function smoothMotion(legs, { stations = [], targetStationId = null, spec = ARM_SPEC, stepDeg = 1, window = 8, passes = 3 } = {}) {
  const dist = maxJointDelta;
  const dense = [legs[0].from];
  for (const leg of legs) {
    const len = leg.ctrl ? dist(leg.from, leg.ctrl) + dist(leg.ctrl, leg.to) : dist(leg.from, leg.to);
    const n = Math.max(1, Math.ceil(len / 0.5));
    for (let s = 1; s <= n; s++) dense.push(evalSmoothJoints(leg.from, leg.to, s / n, leg.ctrl));
  }
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]));
  const total = cum[cum.length - 1];
  const count = Math.max(2, Math.ceil(total / stepDeg) + 1);
  const pts = [];
  let seg = 1;
  for (let i = 0; i < count; i++) {
    const d = (total * i) / (count - 1);
    while (seg < cum.length - 1 && cum[seg] < d) seg++;
    const span = cum[seg] - cum[seg - 1];
    const f = span > 1e-12 ? (d - cum[seg - 1]) / span : 1;
    pts.push(dense[seg - 1].map((v, k) => v + (dense[seg][k] - v) * f));
  }
  pts[count - 1] = [...dense[dense.length - 1]];

  const filtered = (maxWindow) => {
    let smooth = pts;
    for (let p = 0; p < passes; p++) {
      const src = smooth;
      smooth = src.map((q, i) => {
        if (i === 0 || i === count - 1) return q;
        const w = Math.min(maxWindow, i, count - 1 - i);
        return q.map((_, k) => {
          let sum = 0;
          for (let j = i - w; j <= i + w; j++) sum += src[j][k];
          return sum / (2 * w + 1);
        });
      });
    }
    return smooth;
  };

  // Same exemptions as the planners: the target pedestal and the one currently being gripped.
  const exempt = [...[].concat(targetStationId ?? []), ...departingStationIds(legs[0].from, stations, spec)];
  const opts = { stations, targetStationId: exempt.length ? exempt : null, spec };
  for (let w = window; ; w = Math.floor(w / 2)) {
    const motion = filtered(w);
    if (motion.every((q, i) => i === 0 || isSegmentSafe(motion[i - 1], q, null, opts))) return motion;
    if (w < 1) return null;
  }
}

/**
 * Solves a named pose against the current station layout and plans a verified motion to it.
 * Every station pose must go through here: planning without the target id treats the gripped
 * station as an obstacle, which stalls the search for many seconds.
 * Returns { motion, targetStationId, message }; motion is null when the pose cannot be reached.
 */
export function planStationPose(pose, fromDeg, stations) {
  const targetStationId = pose === 'Home' ? null : pose;
  let goals = [ARM_POSES_DEG.Home];
  if (targetStationId) {
    const station = stations.find((s) => s.id === targetStationId);
    const ik = solveArmIK(station.pos, { referenceDeg: fromDeg, stations, targetStationId });
    if (!ik.reachable) {
      return { motion: null, targetStationId, message: ik.message || `Station ${pose} is outside 4-DOF arm reach.` };
    }
    goals = ik.alternatives;
  }
  const motion = planShortestMotion(fromDeg, goals, { stations, targetStationId });
  return {
    motion,
    targetStationId,
    message: motion ? '' : 'No collision-free path to this station: the arm would hit another pedestal.',
  };
}

/**
 * Closed-form analytic 4-DOF inverse kinematics for ARM_SPEC.
 * Returns { reachable, reason, anglesDeg, pFK, positionError, alternatives }. `alternatives` holds one
 * pose per shoulder side and elbow direction (the preferred `anglesDeg` first), each about as top-down
 * as the best one, so a planner can pick whichever is closest to travel to.
 */
export function solveArmIK(targetXYZ, { referenceDeg = ARM_POSES_DEG.Reach, stations = [], targetStationId = null, spec = ARM_SPEC, goalDeg = null } = {}) {
  const [tx, ty, tz] = targetXYZ;
  const rHoriz = Math.hypot(tx, tz);
  if (rHoriz < STATION_CONSTRAINTS.minBaseRadius) {
    return { reachable: false, reason: 'too_close', anglesDeg: null, pFK: null, positionError: Infinity };
  }

  const hBase = spec.joints[0].offset[1] + spec.joints[1].offset[1];
  const L1 = spec.joints[2].offset[1];
  const L2 = spec.joints[3].offset[1];
  const L3 = spec.endEffectorOffset[1];
  const v = ty - hBase;

  if (Math.hypot(rHoriz, v) > L1 + L2 + L3 + 1e-9) {
    return { reachable: false, reason: 'out_of_reach', anglesDeg: null, pFK: null, positionError: Infinity };
  }

  const yawBranches = rHoriz > 1e-9
    ? [
        { theta0: Math.atan2(tz, -tx), u: rHoriz },
        { theta0: Math.atan2(-tz, tx), u: -rHoriz },
      ]
    : [{ theta0: (referenceDeg[0] ?? 0) * DEG2RAD, u: 0 }];

  const pitchCandidatesDeg = [
    180, 165, 150, 135, 120, 105, 90, 75, 60, 45, 30, 15, 0, -15, -30, -45, -60,
    175, 170, 160, 155, 145, 140, 130, 125, 115, 110, 100, 95, 85, 80, 70, 65, 55, 50, 40, 35, 25, 20, 10, 5,
  ];
  let best = null;
  let bestScore = Infinity;
  const groups = new Map();
  let sawJointLimit = false;
  let blockedReason = null;
  let blockedMessage = '';

  for (const yb of yawBranches) {
    const deg0 = yb.theta0 * RAD2DEG;
    if (deg0 < spec.joints[0].limitsDeg[0] - 1e-6 || deg0 > spec.joints[0].limitsDeg[1] + 1e-6) continue;

    const radialPitch = Math.atan2(Math.abs(yb.u), v) * RAD2DEG;
    const candidates = [
      ...pitchCandidatesDeg,
      radialPitch,
      radialPitch + 5,
      radialPitch - 5,
      radialPitch + 12,
      radialPitch - 12,
    ];

    for (const pitchDeg of candidates) {
      const phi = (yb.u >= 0 ? pitchDeg : -pitchDeg) * DEG2RAD;
      const uw = yb.u - L3 * Math.sin(phi);
      const vw = v - L3 * Math.cos(phi);
      const d2 = uw * uw + vw * vw;
      const cos2 = (d2 - L1 * L1 - L2 * L2) / (2 * L1 * L2);
      if (cos2 < -1 - 1e-7 || cos2 > 1 + 1e-7) continue;

      const c2 = Math.max(-1, Math.min(1, cos2));
      const baseTheta2 = Math.acos(c2);

      for (const sign of [1, -1]) {
        const theta2 = sign * baseTheta2;
        const theta1 = wrapPi(Math.atan2(uw, vw) - Math.atan2(L2 * Math.sin(theta2), L1 + L2 * Math.cos(theta2)));
        const theta3 = wrapPi(phi - theta1 - theta2);

        const deg = [deg0, theta1 * RAD2DEG, theta2 * RAD2DEG, theta3 * RAD2DEG];
        const inLimits = spec.joints.every((j, i) => deg[i] >= j.limitsDeg[0] - 1e-6 && deg[i] <= j.limitsDeg[1] + 1e-6);
        if (!inLimits) {
          sawJointLimit = true;
          continue;
        }
        const clamped = deg.map((d, i) => Math.max(spec.joints[i].limitsDeg[0], Math.min(spec.joints[i].limitsDeg[1], d)));
        const safety = isPoseSafe(clamped, { stations, targetStationId, spec });
        if (!safety.safe) {
          blockedReason = safety.reason;
          blockedMessage = safety.message;
          continue;
        }
        const pFK = armPoints(clamped, spec)[3];
        const err = distance3(pFK, targetXYZ);
        if (err > 1e-5) continue;

        const travel = clamped.reduce((acc, d, i) => acc + Math.abs(d - (referenceDeg[i] ?? 0)), 0);
        const key = `${yb.u >= 0}${sign}`;
        const offTopDown = Math.abs(180 - pitchDeg);
        const held = groups.get(key);
        if (!held || offTopDown < held.offTopDown || (offTopDown === held.offTopDown && travel < held.travel)) {
          groups.set(key, { anglesDeg: clamped, offTopDown, travel });
        }
        const flipPenalty = yb.u < 0 ? 45 : 0;
        // Path sampling (goalDeg set) favours continuity with the previous pose and the goal pose
        // instead of the top-down preference, so consecutive IK samples stay on one branch.
        const score = goalDeg
          ? travel + flipPenalty + 0.3 * clamped.reduce((acc, d, i) => acc + Math.abs(d - (goalDeg[i] ?? 0)), 0)
          : travel + flipPenalty + Math.abs(180 - pitchDeg) * 0.85;
        if (score < bestScore) {
          bestScore = score;
          best = { reachable: true, reason: 'ok', message: '', anglesDeg: clamped, pFK, positionError: err };
        }
      }
    }
  }

  if (best) {
    const others = [...groups.values()];
    // Never trade a top-down grasp for a much flatter one just to shorten the path.
    const limit = Math.min(...others.map((g) => g.offTopDown)) + 30;
    best.alternatives = [
      best.anglesDeg,
      ...others.filter((g) => g.offTopDown <= limit && maxJointDelta(g.anglesDeg, best.anglesDeg) > 1).map((g) => g.anglesDeg),
    ];
    return best;
  }
  return {
    reachable: false,
    reason: blockedReason || (sawJointLimit ? 'joint_limit' : 'out_of_reach'),
    message: blockedMessage || (sawJointLimit ? 'Target exceeds 4-DOF joint limits' : 'Target is outside 4-DOF spherical reach'),
    anglesDeg: null,
    pFK: null,
    positionError: Infinity,
    alternatives: [],
  };
}

/** Snaps (x, z) to the optical breadboard M6 hole grid within table bounds. */
export function snapToBreadboardGrid(x, z, constraints = STATION_CONSTRAINTS) {
  const { gridPitch, tableBounds } = constraints;
  const cx = Math.max(tableBounds.minX, Math.min(tableBounds.maxX, x));
  const cz = Math.max(tableBounds.minZ, Math.min(tableBounds.maxZ, z));
  return [
    Math.round(cx / gridPitch) * gridPitch,
    Math.round(cz / gridPitch) * gridPitch,
  ];
}

/**
 * Validates a candidate station [x, y, z] against base keep-out, overlap, the current arm pose, and
 * 4-DOF IK reachability of this station and every other one. Cheap enough to run on each pointer move.
 * Set `held` when the arm is at this station, so the gripper may stay close to it.
 */
export function validateStationPlacement(stationId, targetXYZ, stationsMap = {}, constraints = STATION_CONSTRAINTS, { armDeg = null, held = false, spec = ARM_SPEC } = {}) {
  const [x, , z] = targetXYZ;
  const r = Math.hypot(x, z);
  if (r < constraints.minBaseRadius) {
    return { valid: false, reason: 'too_close', message: `Too close to robot base (r < ${constraints.minBaseRadius} m)`, ik: null };
  }
  for (const [otherId, pos] of Object.entries(stationsMap)) {
    if (otherId === stationId) continue;
    if (Math.hypot(x - pos[0], z - pos[2]) < constraints.minStationSpacing) {
      return { valid: false, reason: 'overlap', message: `Too close to ${otherId} (< ${constraints.minStationSpacing} m)`, ik: null };
    }
  }
  if (r > constraints.maxReachRadius) {
    return { valid: false, reason: 'out_of_reach', message: `Outside ${constraints.maxReachRadius} m reach envelope`, ik: null };
  }
  if (armDeg && held) {
    // Same clearance the planner gives the target, so a pose rejected here could not start a motion.
    const start = isPoseSafe(armDeg, { stations: [{ id: stationId, pos: targetXYZ }], targetStationId: stationId, spec });
    if (start.reason === 'station_collision') {
      return { valid: false, reason: 'arm_collision', message: `Pedestal would clip into the arm (${stationId})`, ik: null };
    }
  } else if (armDeg) {
    const { frames, T0n } = forwardKinematics(armDeg.map((d) => (d ?? 0) * DEG2RAD), spec);
    const pts = [1, 2, 3].map((i) => getTranslation(frames[i]));
    pts.push(getTranslation(T0n));
    for (let s = 0; s < pts.length - 1; s++) {
      const [a, b] = [pts[s], pts[s + 1]];
      for (let k = 0; k <= 16; k++) {
        const u = k / 16;
        const px = a[0] + (b[0] - a[0]) * u;
        const py = a[1] + (b[1] - a[1]) * u;
        const pz = a[2] + (b[2] - a[2]) * u;
        if (py <= targetXYZ[1] + 0.08 && Math.hypot(px - x, pz - z) < 0.22) {
          return { valid: false, reason: 'arm_collision', message: `Pedestal would clip into the arm (${stationId})`, ik: null };
        }
      }
    }
  }
  // Include the candidate itself: the arm must also clear the pedestal it is reaching for.
  const stationList = Object.entries({ ...stationsMap, [stationId]: targetXYZ }).map(([id, pos]) => ({ id, pos }));
  const ik = solveArmIK(targetXYZ, { stations: stationList, targetStationId: stationId });
  if (!ik.reachable) {
    return { valid: false, reason: ik.reason, message: ik.message || 'Target exceeds 4-DOF joint limits / reach', ik };
  }
  const hidden = stationList.find((s) => s.id !== stationId && !solveArmIK(s.pos, { stations: stationList, targetStationId: s.id }).reachable);
  if (hidden) {
    return { valid: false, reason: 'blocks_station', message: `The arm could not reach ${hidden.id} with this station here`, ik };
  }
  return { valid: true, reason: 'ok', message: '', ik };
}
