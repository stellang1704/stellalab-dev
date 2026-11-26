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
