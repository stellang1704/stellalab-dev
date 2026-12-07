/**
 * Project 03 — Articulated Industrial Robotic Arm & Kinematics Visualizer.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with a cutaway view, kinematic overlays and lever-arm telemetry.
 */
export const D2R = Math.PI / 180;

export const TRAJ_MAX_PTS = 256;

export const POSE_LABELS = { Home: 'Home', Reach: 'Optics', Pick: 'Gauge', Inspect: 'Sensor' };

export const POSE_TIPS = {
  Home: 'Return to the Home pose',
  Reach: 'Move to the Optics station (75 mm lens module)',
  Pick: 'Move to the Gauge station (80 mm calibration block)',
  Inspect: 'Move to the Sensor station (63 mm touch probe)',
};

/** Plain names of the five rigid links, base first. */
export const LINK_NAMES = ['Base', 'Rotating column', 'Upper arm', 'Forearm', 'Wrist and gripper'];

/** What the jaws close on at each station: a round body's radius, or a block's half extents (m). */
export const PAYLOAD_GRIP = {
  Pick: { halfExtents: [0.04, 0.04, 0.04] }, // 80 mm gauge block
  Reach: { radius: 0.0376 }, // 75 mm lens module
  Inspect: { radius: 0.0315 }, // 63 mm touch probe
};

/** Replaces station ids in planner messages with the labels shown in the HUD. */
export const labelStations = (msg) => msg.replace(/\b(Reach|Pick|Inspect)\b/g, (k) => POSE_LABELS[k]);
