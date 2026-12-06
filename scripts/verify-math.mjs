#!/usr/bin/env node
/**
 * verify-3d-math — automated numerical verification for the three STELLALAB.DEV pillars.
 *
 *   P01  Spectrum: V0 round trip, V1a ColorChecker, V2 chromaticity/CCT, V3 band convergence, CIEDE2000, negative control
 *   P02  OpenGL (−Z fwd, +Y up) back-projection: round-trip, point-to-plane RMSE, ΔX/ΔY spans
 *        on a 4.0 × 3.0 m calibration plane at 5.0 m (fronto-parallel + 30° tilt),
 *        and camera.matrixWorld agreement with Three.js
 *   P03  pure-JS homogeneous FK chain vs. THREE.Object3D endEffector.matrixWorld
 *
 * Usage:  node scripts/verify-math.mjs [--json]
 * Exit code 0 = all PASS, 1 = at least one FAIL.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(resolve(root, p)).href);

const S = await imp('src/math/spatialImagingMath.js');
const F = await imp('src/math/roboticArmFK.js');
const M = await imp('src/math/mat4.js');
const { D65, xyzReference } = await imp('src/math/spectral.js');
const { SOURCES, BRADFORD, BRADFORD_INV, cctMcCamy, deltaE2000, whitePoint, xyChromaticity, xyzToLab } = await imp('src/math/colorimetry.js');
const { COLORCHECKER } = await imp('src/math/colorCheckerData.js');
const { createJakobTable } = await imp('src/math/jakob.js');
const { comparePatches, verifyBandConvergence, verifyChromaticity, verifyRoundTrip } = await imp('src/routes/spectrum/model.js');

let THREE = null;
try {
  THREE = await import(pathToFileURL(resolve(root, 'node_modules/three/build/three.module.js')).href);
} catch {
  /* three not installed: Three.js cross-checks are reported as SKIP */
}

const results = [];
const fmt = (x) => (typeof x === 'number' ? (Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(3) : x.toFixed(6)) : String(x));
function check(project, name, value, threshold, extra = '') {
  const pass = value <= threshold;
  results.push({ project, name, value, threshold, status: pass ? 'PASS' : 'FAIL', extra });
}
function skip(project, name, why) {
  results.push({ project, name, value: NaN, threshold: NaN, status: 'SKIP', extra: why });
}

// ─────────────────────────────── P01 — Spectrum ───────────────────────────────
{
  const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
  const ref = readJson('data/reference.json');
  const table = createJakobTable(new Uint8Array(readFileSync(resolve(root, 'data/spectrum/jakob_srgb.bin'))).buffer);
  const white = whitePoint(D65);
  const worst = (pairs) => Math.max(...pairs.map(([a, b]) => Math.abs(a - b)));

  // V1a: ColorChecker 24 under D65, hand-written JS vs colour-science (reference.json)
  const de = ref.colorChecker.patches.map((p, i) => deltaE2000(xyzToLab(xyzReference(COLORCHECKER[i], D65), white), p.lab));
  check('P01', 'V1a ColorChecker under D65 vs colour-science — mean ΔE00', de.reduce((s, v) => s + v, 0) / de.length, 0.05);

  // V0: sRGB → spectrum → XYZ under D65
  const v0 = verifyRoundTrip(table);
  check('P01', 'V0 round trip — mean ΔE00', v0.mean, 0.1);
  check('P01', 'V0 round trip — max ΔE00', v0.max, 0.5);

  // V2: light source chromaticity and CCT
  check('P01', 'V2 chromaticity A, D50, D65, F2, F11 — max |Δx|,|Δy| vs CIE', verifyChromaticity(), 5e-4);
  const cct = { A: 2856, D50: 5003, D65: 6504 };
  check('P01', 'V2 McCamy CCT of A, D50, D65 — max |ΔT| (K)', Math.max(...Object.entries(cct).map(([n, t]) => Math.abs(cctMcCamy(xyChromaticity(whitePoint(SOURCES[n]))) - t))), 10);

  // V3: band convergence
  const v3 = verifyBandConvergence();
  check('P01', 'V3 smallest N with max ΔE00 < 1 for every source (N ≤ 40)', v3.smallest ?? Infinity, 40, `N = ${v3.smallest}`);

  // Spectral engine vs reference.json
  const xyzErr = Math.max(...Object.values(ref.spectra).map((s) => worst(xyzReference(s.reflectance, D65).map((v, i) => [v, s.xyz[i]]))));
  check('P01', '5 nm XYZ vs colour-science — max |Δ|', xyzErr, 1e-9);
  const sharma = [2.0425, 2.8615, 3.4412, 2.3669, 27.1492, 22.8977, 31.903, 19.4535];
  check('P01', 'CIEDE2000 vs Sharma 2005 pairs — max |Δ|', worst(sharma.map((d, i) => [deltaE2000(ref.deltaE2000[i].lab1, ref.deltaE2000[i].lab2), d])), 5e-5);
  check('P01', 'Bradford matrix times its inverse — max |Δ| from I', Math.max(...BRADFORD.flatMap((row, i) => BRADFORD_INV[0].map((_, j) => Math.abs(row.reduce((s, x, k) => s + x * BRADFORD_INV[k][j], 0) - (i === j ? 1 : 0))))), 1e-6);

  // Negative control: the RGB baseline must fail under a spiky source and hold under D65
  check('P01', 'Negative control: RGB baseline error under LED-RGB1 must exceed 3 ΔE00 (inverted)', comparePatches({ source: 'LED-RGB1', bands: null }).mean > 3 ? 0 : 1, 0);
  check('P01', 'RGB baseline equals spectral under D65 — max ΔE00', comparePatches({ source: 'D65', bands: null }).max, 0.5);
}

// ─────────────────────────── P02 — Spatial Imaging ──────────────────────────
{
  const W = 640, H = 480, FOV = 60, DIST = 5.0;
  const K = S.intrinsicsFromFov(FOV, W, H);

  // Round trip project → backProject (OpenGL convention)
  let rt = 0;
  for (const p of [[0.3, -0.2, -4], [-1.5, 1.1, -7.2], [0, 0, -2]]) {
    const { u, v, D } = S.project(p, K);
    rt = Math.max(rt, M.distance3(S.backProject(u, v, D, K), p));
  }
  check('P02', 'project → backProject round-trip error (m)', rt, 1e-12);

  // Sign convention sanity: pixel above centre (v < cy) must give +Y; right of centre +X; forward −Z
  const pTopRight = S.backProject(K.cx + 100, K.cy - 100, 3, K);
  const signOK = pTopRight[0] > 0 && pTopRight[1] > 0 && pTopRight[2] < 0 ? 0 : 1;
  check('P02', 'Axis convention −Z fwd / +Y up (0 = OK)', signOK, 0);

  // Camera on +Z axis at distance 5 looking at origin (−Z): matrixWorld = translation(0,0,5)
  const camWorld = M.translation(0, 0, DIST);

  // Three.js camera.matrixWorld agreement
  if (THREE) {
    const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 100);
    cam.position.set(0, 0, DIST);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    let e = 0;
    for (let i = 0; i < 16; i++) e = Math.max(e, Math.abs(cam.matrixWorld.elements[i] - camWorld[i]));
    check('P02', 'camera.matrixWorld vs. pure-JS pose (max elem Δ)', e, 1e-12);

    // Three.js projection: NDC of a back-projected pixel must map back to the same pixel
    const pc = S.backProject(100.5, 50.5, 6.0, K);
    const v = new THREE.Vector3(...M.transformPoint(camWorld, pc)).project(cam);
    const u2 = (v.x * 0.5 + 0.5) * W, v2 = (1 - (v.y * 0.5 + 0.5)) * H;
    check('P02', 'Intrinsics K vs. Three.js projectionMatrix (px)', Math.hypot(u2 - 100.5, v2 - 50.5), 1e-6);
  } else {
    skip('P02', 'camera.matrixWorld vs. Three.js', 'three not installed');
  }

  for (const tilt of [0, 30]) {
    const plane = S.makeCalibrationPlane({ width: 4.0, height: 3.0, center: [0, 0, 0], tiltDeg: tilt });
    const depth = S.synthesizePlaneDepth(K, camWorld, plane);
    const { points, count } = S.backProjectDepthBuffer(depth, K, camWorld);
    const ev = S.evaluateCalibration(points, count, plane, K, DIST);
    const tag = `${tilt}° plane`;
    check('P02', `${tag}: point-to-plane RMSE (m)`, ev.rmse, 1e-4, `${count} pts`);
    // Span accuracy is limited by pixel sampling: tolerance = 2 × pixel footprint on target
    const tol = 2 * ev.footprint;
    check('P02', `${tag}: |ΔX − 4.0| (m)`, ev.errX, tol, `ΔX = ${ev.dX.toFixed(4)} m, tol = ${tol.toFixed(4)}`);
    check('P02', `${tag}: |ΔY − 3.0| (m)`, ev.errY, tol, `ΔY = ${ev.dY.toFixed(4)} m, tol = ${tol.toFixed(4)}`);
  }

  // Negative control: Euclidean ray distance used as D must FAIL the planarity test (proves the test is sensitive)
  {
    const plane = S.makeCalibrationPlane({ tiltDeg: 0 });
    const depth = S.synthesizePlaneDepth(K, camWorld, plane);
    const euclid = new Float32Array(depth.length);
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const D = depth[v * W + u];
      if (!D) continue;
      const r = S.backProject(u + 0.5, v + 0.5, D, K);
      euclid[v * W + u] = Math.hypot(...r);
    }
    const { points, count } = S.backProjectDepthBuffer(euclid, K, camWorld);
    const rmseWrong = S.pointToPlaneRMSE(points, count, plane);
    check('P02', 'Negative control: Euclidean-D RMSE must be > 1 cm (inverted)', rmseWrong > 0.01 ? 0 : 1, 0,
      `RMSE_wrong = ${rmseWrong.toFixed(4)} m`);
  }
}

// ──────────────────────────── P03 — Robotic Arm ─────────────────────────────
{
  const D2R = Math.PI / 180;
  if (THREE) {
    // Build a THREE.Object3D hierarchy from the same URDF ARM_SPEC
    const root3 = new THREE.Object3D();
    if (F.ARM_SPEC.rootRpy) root3.rotation.set(F.ARM_SPEC.rootRpy[0], F.ARM_SPEC.rootRpy[1], F.ARM_SPEC.rootRpy[2], 'ZYX');
    const joints = [];
    let parent = root3;
    for (const j of F.ARM_SPEC.joints) {
      const base = new THREE.Object3D();
      base.position.set(...j.offset);
      if (j.rpy) base.rotation.set(j.rpy[0], j.rpy[1], j.rpy[2], 'ZYX');
      parent.add(base);
      const o = new THREE.Object3D();
      base.add(o);
      joints.push({ obj: o, axis: j.axis, sign: j.axisSign ?? 1 });
      parent = o;
    }
    const ee = new THREE.Object3D();
    ee.position.set(...F.ARM_SPEC.endEffectorOffset);
    parent.add(ee);

    let maxErr = 0;
    for (const cfg of F.VALIDATION_CONFIGS_DEG) {
      const th = cfg.map((d) => d * D2R);
      joints.forEach((j, i) => { j.obj.rotation.set(0, 0, 0); j.obj.rotation[j.axis] = j.sign * th[i]; });
      root3.updateMatrixWorld(true);
      const pThree = new THREE.Vector3().setFromMatrixPosition(ee.matrixWorld).toArray();
      const pFK = F.endEffectorPosition(th);
      const e = F.fkError(pFK, pThree);
      maxErr = Math.max(maxErr, e);
      check('P03', `FK e = ‖P_FK − P_three‖₂ @ [${cfg.join(', ')}]°`, e, 1e-9,
        `P = [${pFK.map((x) => x.toFixed(4)).join(', ')}]`);
    }
    check('P03', 'FK max error over all configs (m)', maxErr, 1e-9);
  } else {
    skip('P03', 'FK vs. Three.js matrixWorld', 'three not installed');
  }

  // Analytic 4-DOF zero pose & +90 deg Base yaw checks against the rebuilt arm's dimensions
  const zero = F.endEffectorPosition([0, 0, 0, 0]);
  check('P03', 'Zero pose TCP = (0.30, 2.76, 0) m', F.fkError(zero, [0.3, 2.76, 0]), 1e-12, `TCP = [${zero.map((v) => v.toFixed(4)).join(', ')}]`);
  const yaw90 = F.endEffectorPosition([90 * D2R, 30 * D2R, 0, 0]);
  const base0 = F.endEffectorPosition([0, 30 * D2R, 0, 0]);
  check('P03', 'Base yaw +90° rotates +X into −Z (m)', Math.abs(yaw90[2] + base0[0]), 1e-12);
}

// ───────────────────────────────── Report ───────────────────────────────────
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ three: THREE?.REVISION ?? null, results }, null, 2));
} else {
  console.log(`\nverify-3d-math  (three r${THREE?.REVISION ?? 'n/a'})\n`);
  const w = Math.max(...results.map((r) => r.name.length));
  for (const r of results) {
    const icon = r.status === 'PASS' ? '✔' : r.status === 'FAIL' ? '✘' : '–';
    console.log(`${icon} ${r.status.padEnd(4)} ${r.project}  ${r.name.padEnd(w)}  ${fmt(r.value).padStart(12)}  ≤ ${fmt(r.threshold)}  ${r.extra}`);
  }
}
const failed = results.filter((r) => r.status === 'FAIL').length;
const passed = results.filter((r) => r.status === 'PASS').length;
console.log(`\n${passed} passed, ${failed} failed, ${results.length - passed - failed} skipped\n`);
process.exit(failed ? 1 : 0);
