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
export const DEG2RAD = Math.PI / 180;

export const SCAN_SECTORS = Object.freeze({
  fi: Object.freeze({
    id: 'fi',
    code: 'FI // JOENSUU',
    shortLabel: 'FI · Joensuu',
    gps: '62°36\'N 29°45\'E',
    regime: 'Continuous lakeland terrain relief',
    url: '/models/spatial/sector_fi.glb',
    defaultDronePose: Object.freeze({ x: 4, y: 26, z: 32, pitch: -35, yaw: 0 }),
    camPose: Object.freeze({ pos: [-36, 31, 38], target: [0, 5, 0] }),
  }),
  fr: Object.freeze({
    id: 'fr',
    code: 'FR // ST-ÉTIENNE',
    shortLabel: 'FR · St-Étienne',
    gps: '45°26\'N 04°23\'E',
    regime: 'Truss canopy & courtyard occlusion',
    url: '/models/spatial/sector_fr.glb',
    defaultDronePose: Object.freeze({ x: 0, y: 26, z: 32, pitch: -35, yaw: 0 }),
    camPose: Object.freeze({ pos: [-34, 32, 39], target: [0, 6, 0] }),
  }),
  be: Object.freeze({
    id: 'be',
    code: 'BE // LEUVEN',
    shortLabel: 'BE · Leuven',
    gps: '50°52\'N 04°42\'E',
    regime: 'Oblique stepped gables & belfry spire',
    url: '/models/spatial/sector_be.glb',
    defaultDronePose: Object.freeze({ x: -4, y: 28, z: 32, pitch: -35, yaw: 0 }),
    camPose: Object.freeze({ pos: [-36, 32, 38], target: [0, 7, 0] }),
  }),
  jp: Object.freeze({
    id: 'jp',
    code: 'JP // TOYOHASHI',
    shortLabel: 'JP · Toyohashi',
    gps: '34°46\'N 137°23\'E',
    regime: 'High-density towers & viaduct discontinuity',
    url: '/models/spatial/sector_jp.glb',
    defaultDronePose: Object.freeze({ x: 0, y: 32, z: 34, pitch: -35, yaw: 0 }),
    camPose: Object.freeze({ pos: [-37, 35, 39], target: [0, 8, 0] }),
  }),
});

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
  const { width, height, fx, fy, cx, cy } = K;
  const m = cameraMatrixWorld;
  const buf = out ?? new Float32Array(Math.ceil(width / stride) * Math.ceil(height / stride) * 3);
  let n = 0;
  for (let v = 0; v < height; v += stride) {
    for (let u = 0; u < width; u += stride) {
      const D = depth[v * width + u];
      if (!(D > 0) || D > maxDepth) continue;
      // backProject() then transformPoint(), inlined: this runs per pixel and must not allocate.
      const x = ((u + 0.5 - cx) / fx) * D;
      const y = -((v + 0.5 - cy) / fy) * D;
      const z = -D;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      buf[n * 3] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
      buf[n * 3 + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      buf[n * 3 + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
      n++;
    }
  }
  return { points: buf, count: n };
}

/** Flip a WebGL readback (row 0 = bottom) into image convention (row 0 = top), single channel from RGBA. */
export function rgbaReadbackToDepth(rgba, width, height, channel = 0, outDepth = null) {
  const out = outDepth ?? new Float32Array(width * height);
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

/** Rewrites optical-axis depth as Euclidean ray length, in place: the wrong convention the projection consistency test exposes. */
export function opticalToRayDepth(depth, K) {
  const { width, height, fx, fy, cx, cy } = K;
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) depth[v * width + u] *= Math.hypot((u + 0.5 - cx) / fx, (v + 0.5 - cy) / fy, 1);
  }
  return depth;
}

/** Approximate pixel footprint (m) on a surface at optical depth D — the sampling limit for span agreement. */
export function pixelFootprint(D, K, tiltDeg = 0, stride = 1) {
  return (D * stride) / K.fx / Math.max(Math.cos(tiltDeg * DEG2RAD), 1e-6);
}

/**
 * Sensor noise model for the optional noisy projection consistency check.
 * k: stereo-style depth noise sigma = k * z^2 (1/m). From sigma_z = z^2 * dd / (f * B) with a 0.1 m baseline, f = 208 px
 * (320x240, 60 deg FOV) and 0.05 px of disparity noise: 0.05 / (208 * 0.1) = 2.4e-3.
 * step: 16-bit depth in millimetres (uint16, as common depth cameras report), so 65.535 m full range.
 */
export const SENSOR_NOISE = { k: 2.4e-3, bits: 16, step: 1e-3, seed: 0x5eed };

/** Small seeded generator (mulberry32) so the noisy numbers are reproducible. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a new depth buffer with Gaussian noise (sigma = k z^2) and quantization; pixels with no depth stay empty. */
export function applySensorNoise(depth, { k = SENSOR_NOISE.k, step = SENSOR_NOISE.step, seed = SENSOR_NOISE.seed, bits = SENSOR_NOISE.bits } = {}) {
  const rand = seededRandom(seed);
  const top = (2 ** bits - 1) * step;
  const out = new Float64Array(depth.length);
  for (let i = 0; i < depth.length; i++) {
    const z = depth[i];
    if (!(z > 0)) continue;
    const gauss = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); // Box-Muller
    out[i] = Math.min(Math.round((z + k * z * z * gauss) / step) * step, top);
  }
  return out;
}

/** Point-to-plane RMSE of the same depth after the sensor noise model; the clean depth buffer is not modified. */
export function noisyPointToPlaneRMSE(depth, K, cameraMatrixWorld, plane, opts = {}) {
  const { points, count } = backProjectDepthBuffer(applySensorNoise(depth), K, cameraMatrixWorld, opts);
  return pointToPlaneRMSE(points, count, plane);
}

/** Full evaluation: RMSE + spans vs. ground truth. */
export function evaluateCalibration(points, count, plane, K, cameraDistance, stride = 1) {
  const rmse = pointToPlaneRMSE(points, count, plane);
  const { dX, dY } = planeSpans(points, count, plane);
  const footprint = pixelFootprint(cameraDistance, K, plane.tiltDeg, stride);
  return {
    count,
    rmse,
    dX,
    dY,
    errX: Math.abs(dX - plane.width),
    errY: Math.abs(dY - plane.height),
    footprint,
    stride,
  };
}

/** Compute live valid depth range and ray count from a depth buffer. */
export function computeDepthStats(depth, maxDepth = Infinity) {
  let minDepth = Infinity;
  let maxOut = -Infinity;
  let validCount = 0;
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i];
    if (!(d > 0) || d > maxDepth) continue;
    if (d < minDepth) minDepth = d;
    if (d > maxOut) maxOut = d;
    validCount++;
  }
  return validCount > 0 ? { minDepth, maxDepth: maxOut, validCount } : { minDepth: 0, maxDepth: 0, validCount: 0 };
}

const SPECTRAL_STOPS = [
  [0.106, 0.843, 1.000], // #1bd7ff Deep Cyan
  [0.302, 0.553, 1.000], // #4d8dff Electric Blue
  [0.510, 0.427, 0.965], // #826df6 Stella Indigo
  [0.831, 0.357, 1.000], // #d45bff Magenta
  [1.000, 0.722, 0.302], // #ffb84d Amber Gold
];

/** Zero-allocation spectral colormap lookup writing normalized RGB floats into outArray[offset..offset+2]. */
export function sampleSpectralColormap(t, outArray, offset = 0) {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  const scaled = clamped * (SPECTRAL_STOPS.length - 1);
  const idx = Math.min(SPECTRAL_STOPS.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = SPECTRAL_STOPS[idx];
  const b = SPECTRAL_STOPS[idx + 1];
  outArray[offset] = a[0] + (b[0] - a[0]) * f;
  outArray[offset + 1] = a[1] + (b[1] - a[1]) * f;
  outArray[offset + 2] = a[2] + (b[2] - a[2]) * f;
}
