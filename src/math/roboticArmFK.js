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
  tableBounds: Object.freeze({ minX: -1.65, maxX: 1.65, minZ: -1.45, maxZ: 1.45 }),
});

function wrapPi(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Closed-form analytic 4-DOF inverse kinematics for ARM_SPEC.
 * Returns { reachable, reason, anglesDeg, pFK, positionError }.
 */
export function solveArmIK(targetXYZ, { referenceDeg = ARM_POSES_DEG.Reach, spec = ARM_SPEC } = {}) {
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

  const pitchCandidatesDeg = [105, 90, 120, 75, 135, 60, 150, 45, 165, 30, 15, 0, -15, -30, -45, -60];
  let best = null;
  let bestScore = Infinity;
  let sawJointLimit = false;

  for (const yb of yawBranches) {
    const deg0 = yb.theta0 * RAD2DEG;
    if (deg0 < spec.joints[0].limitsDeg[0] - 1e-6 || deg0 > spec.joints[0].limitsDeg[1] + 1e-6) continue;

    for (const pitchDeg of pitchCandidatesDeg) {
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
        const pFK = endEffectorPosition(clamped.map((d) => d * DEG2RAD), spec);
        const err = distance3(pFK, targetXYZ);
        if (err > 1e-5) continue;

        const travel = clamped.reduce((acc, d, i) => acc + Math.abs(d - (referenceDeg[i] ?? 0)), 0);
        const flipPenalty = yb.u < 0 ? 45 : 0;
        const score = travel + flipPenalty;
        if (score < bestScore) {
          bestScore = score;
          best = { reachable: true, reason: 'ok', anglesDeg: clamped, pFK, positionError: err };
        }
      }
    }
  }

  return best ?? {
    reachable: false,
    reason: sawJointLimit ? 'joint_limit' : 'out_of_reach',
    anglesDeg: null,
    pFK: null,
    positionError: Infinity,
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

/** Validates a candidate station [x, y, z] against base keep-out, overlap, and 4-DOF IK reachability. */
export function validateStationPlacement(stationId, targetXYZ, stationsMap = {}, constraints = STATION_CONSTRAINTS) {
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
  const ik = solveArmIK(targetXYZ);
  if (!ik.reachable) {
    return { valid: false, reason: ik.reason, message: 'Target exceeds 4-DOF joint limits / reach', ik };
  }
  return { valid: true, reason: 'ok', message: '', ik };
}
