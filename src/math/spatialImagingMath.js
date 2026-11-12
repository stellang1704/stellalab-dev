/**
 * Project 02 — Drone-based Spatial Scanning & 3D Reconstruction
 * Pinhole intrinsics, OpenGL camera-space back-projection (−Z forward, +Y up),
 * world transform and calibration-plane evaluation. Pure JS (no Three.js).
 *
 * Image convention: pixel (u, v), origin top-left, v grows downward, pixel centres at +0.5.
 * Depth D(u,v) = linear optical-axis depth (z_view > 0), NOT Euclidean ray length.
 *
 *   x_cam =  ((u − cx) / fx) · D
 *   y_cam = −((v − cy) / fy) · D
 *   z_cam = −D
 *
 * Equivalent CV convention (+Z forward, +Y down): (x, −y, −z)_GL = (x, y, z)_CV, i.e. a single
 * diag(1, −1, −1) flip. Applying both the minus signs above AND a CV flip would flip twice.
 */
import { transformPoint } from './mat4.js';

export const DEG2RAD = Math.PI / 180;

/** fx = fy = (H/2) / tan(FOV_v/2); principal point at image centre. */
export function intrinsicsFromFov(fovDeg, width, height) {
  const fy = height / 2 / Math.tan((fovDeg * DEG2RAD) / 2);
  return { fx: fy, fy, cx: width / 2, cy: height / 2, width, height };
}

export function backProject(u, v, D, K) {
  return [((u - K.cx) / K.fx) * D, -((v - K.cy) / K.fy) * D, -D];
}

/** Inverse of backProject for a camera-space point (OpenGL). Returns { u, v, D }. */
export function project(pCam, K) {
  const D = -pCam[2];
  return { u: K.cx + (pCam[0] / D) * K.fx, v: K.cy - (pCam[1] / D) * K.fy, D };
}

/**
 * Back-project a full depth buffer.
 * depth: Float32Array length W*H, row 0 = TOP image row (flip WebGL readback rows before calling).
 * cameraMatrixWorld: column-major 16 array (THREE camera.matrixWorld.elements).
 * Returns Float32Array of world xyz (only valid samples) and count.
 */
export function backProjectDepthBuffer(depth, K, cameraMatrixWorld, { stride = 1, maxDepth = Infinity, out } = {}) {
  const { width, height } = K;
  const buf = out ?? new Float32Array(Math.ceil(width / stride) * Math.ceil(height / stride) * 3);
  let n = 0;
  for (let v = 0; v < height; v += stride) {
    for (let u = 0; u < width; u += stride) {
      const D = depth[v * width + u];
      if (!(D > 0) || D > maxDepth) continue;
      const pc = backProject(u + 0.5, v + 0.5, D, K);
      const pw = transformPoint(cameraMatrixWorld, pc);
      buf[n * 3] = pw[0];
      buf[n * 3 + 1] = pw[1];
      buf[n * 3 + 2] = pw[2];
      n++;
    }
  }
  return { points: buf, count: n };
}

/** Flip a WebGL readback (row 0 = bottom) into image convention (row 0 = top), single channel from RGBA. */
export function rgbaReadbackToDepth(rgba, width, height, channel = 0) {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width;
    for (let x = 0; x < width; x++) out[y * width + x] = rgba[(src + x) * 4 + channel];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Calibration plane: rectangle of size (w × h) centred at `center`, with in-plane
// unit axes `axisU` (width) and `axisV` (height) and normal n = axisU × axisV.
// ---------------------------------------------------------------------------

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Plane facing +Z (towards a camera on +Z looking down −Z), rotated by tiltDeg about world Y. */
export function makeCalibrationPlane({ width = 4.0, height = 3.0, center = [0, 0, 0], tiltDeg = 0 } = {}) {
  const t = tiltDeg * DEG2RAD;
  const axisU = [Math.cos(t), 0, -Math.sin(t)];
  const axisV = [0, 1, 0];
  const normal = cross(axisU, axisV);
  return { width, height, center, axisU, axisV, normal, tiltDeg };
}

export function pointToPlaneDistance(p, plane) {
  return dot(sub(p, plane.center), plane.normal);
}

export function pointToPlaneRMSE(points, count, plane) {
  let sq = 0;
  for (let i = 0; i < count; i++) {
    const d = pointToPlaneDistance([points[i * 3], points[i * 3 + 1], points[i * 3 + 2]], plane);
    sq += d * d;
  }
  return Math.sqrt(sq / Math.max(count, 1));
}

/** Reconstructed lateral spans ΔX (along axisU) and ΔY (along axisV) in metres. */
export function planeSpans(points, count, plane) {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < count; i++) {
    const r = sub([points[i * 3], points[i * 3 + 1], points[i * 3 + 2]], plane.center);
    const pu = dot(r, plane.axisU);
    const pv = dot(r, plane.axisV);
    minU = Math.min(minU, pu); maxU = Math.max(maxU, pu);
    minV = Math.min(minV, pv); maxV = Math.max(maxV, pv);
  }
  return { dX: maxU - minU, dY: maxV - minV };
}

/**
 * Pure-JS synthetic depth renderer (ground truth for Node verification): ray-casts every
 * pixel centre against the calibration rectangle and stores optical-axis depth z_view.
 * cameraMatrixWorld must be a rigid transform (rotation + translation).
 */
export function synthesizePlaneDepth(K, cameraMatrixWorld, plane) {
  const m = cameraMatrixWorld;
  const origin = [m[12], m[13], m[14]];
  const { width, height } = K;
  const depth = new Float32Array(width * height);
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) {
      const dc = backProject(u + 0.5, v + 0.5, 1, K); // camera-space ray with z_cam = −1
      const dw = [
        m[0] * dc[0] + m[4] * dc[1] + m[8] * dc[2],
        m[1] * dc[0] + m[5] * dc[1] + m[9] * dc[2],
        m[2] * dc[0] + m[6] * dc[1] + m[10] * dc[2],
      ];
      const denom = dot(dw, plane.normal);
      if (Math.abs(denom) < 1e-12) continue;
      const s = dot(sub(plane.center, origin), plane.normal) / denom; // s = optical-axis depth since z_cam = −1
      if (s <= 0) continue;
      const hit = [origin[0] + dw[0] * s, origin[1] + dw[1] * s, origin[2] + dw[2] * s];
      const r = sub(hit, plane.center);
      if (Math.abs(dot(r, plane.axisU)) > plane.width / 2 || Math.abs(dot(r, plane.axisV)) > plane.height / 2) continue;
      depth[v * width + u] = s;
    }
  }
  return depth;
}

/** Approximate pixel footprint (m) on a surface at optical depth D — the sampling limit for span accuracy. */
export function pixelFootprint(D, K, tiltDeg = 0) {
  return D / K.fx / Math.max(Math.cos(tiltDeg * DEG2RAD), 1e-6);
}

/** Full evaluation: RMSE + spans vs. ground truth. */
export function evaluateCalibration(points, count, plane, K, cameraDistance) {
  const rmse = pointToPlaneRMSE(points, count, plane);
  const { dX, dY } = planeSpans(points, count, plane);
  const footprint = pixelFootprint(cameraDistance, K, plane.tiltDeg);
  return {
    count,
    rmse,
    dX,
    dY,
    errX: Math.abs(dX - plane.width),
    errY: Math.abs(dY - plane.height),
    footprint,
  };
}
