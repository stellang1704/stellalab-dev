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
