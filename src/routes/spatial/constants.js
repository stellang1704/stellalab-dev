import * as THREE from 'three';
import { SCAN_SECTORS } from '../../math/spatialImagingMath.js';

/**
 * Project 02 — Real-Time Depth-Sensor Simulation & 3D Reconstruction.
 * Depth pass writes linear optical-axis depth D = −z_view into a FloatType target
 * (WebGL cannot read DEPTH_ATTACHMENT), flips rows bottom-to-top, and back-projects
 * into OpenGL camera space (−Z fwd, +Y up) then P_world = camera.matrixWorld · P_cam.
 */
export const SENSOR = { W: 320, H: 240, FOV: 60, near: 0.1, far: 120 };

export const CAL_DIST = 5.0;

/** Projection-consistency slider limits: inside them the whole 4 × 3 m target stays in the sensor view. */
export const CAL_RANGE = { minDist: 4.5, maxDist: 12, maxTilt: 60 };

export const CAL_CENTER_Y = 1.85; // Lifts 4x3 m target bottom edge to y=0.35 m above world grid (prevents Z-fighting)

export const CAL_CAM_POS = [-6.9, 4.2, 7.65];
export const CAL_CAM_TARGET = [-0.3, CAL_CENTER_Y, 1.95];

export const LAYER_CAL = 1;

export const SECTOR_LIST = Object.values(SCAN_SECTORS);

export const RES_PRESETS = [
  { w: 160, h: 120, stride: 2, label: '160×120' },
  { w: 320, h: 240, stride: 1, label: '320×240' },
  { w: 640, h: 480, stride: 1, label: '640×480' },
  { w: 960, h: 720, stride: 1, label: '960×720' },
  { w: 1280, h: 960, stride: 1, label: '1280×960' },
];

export function assessResolutionRisk(preset, { lastScanMs, renderer }) {
  if (preset.w < 640) return null;
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
  const mem = typeof navigator !== 'undefined' ? (navigator.deviceMemory || 8) : 8;
  const isCompact = typeof window !== 'undefined' && (window.innerWidth <= 900 || window.innerHeight > window.innerWidth);
  const maxTex = renderer?.capabilities?.maxTextureSize || 4096;
  const lowSpec = isCompact || cores <= 4 || mem <= 4 || maxTex < 4096 || lastScanMs > 28;
  if (preset.w < 960 && !lowSpec) return null;
  const ptsK = Math.round((preset.w * preset.h) / 1000);
  return `${preset.label} reconstructs ~${ptsK.toLocaleString()}k points per scan via FloatType GPU readback and may cause frame drops or lag on this device.`;
}

export const DIORAMA_CLIP_PLANES = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), 35.7),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), 35.7),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), 35.7),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), 35.7),
];
