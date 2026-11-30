/**
 * Project 03 — Articulated Industrial Robotic Arm & Kinematics Visualizer.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with an X-ray ghost-shell view, kinematic overlays, and
 * real lever-arm telemetry.
 */
export const D2R = Math.PI / 180;

export const TRAJ_MAX_PTS = 256;

export const POSE_LABELS = { Home: 'Home', Reach: 'Optics', Pick: 'Gauge', Inspect: 'Sensor' };

export const POSE_TIPS = {
  Home: 'Animate to Home pose',
  Reach: 'Move to Optics lens mount station',
  Pick: 'Move to Gauge calibration block station',
  Inspect: 'Move to Sensor metrology probe station',
};

/** Replaces station ids in planner messages with the labels shown in the HUD. */
export const labelStations = (msg) => msg.replace(/\b(Reach|Pick|Inspect)\b/g, (k) => POSE_LABELS[k]);
