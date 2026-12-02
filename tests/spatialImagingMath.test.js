import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePipAutoVisibility } from '../src/routes/spatial/session.js';
import {
  SCAN_SECTORS,
  intrinsicsFromFov,
  project,
  backProject,
  rgbaReadbackToDepth,
  backProjectDepthBuffer,
  makeCalibrationPlane,
  synthesizePlaneDepth,
  pixelFootprint,
  evaluateCalibration,
  computeDepthStats,
  sampleSpectralColormap,
} from '../src/math/spatialImagingMath.js';
import { multiply, rotationX, rotationY, transformPoint, translation } from '../src/math/mat4.js';

test('SCAN_SECTORS exports canonical fi, fr, be, jp metadata in 2x2 order without leaking program names', () => {
  assert.deepEqual(Object.keys(SCAN_SECTORS), ['fi', 'fr', 'be', 'jp']);
  for (const id of ['fi', 'fr', 'be', 'jp']) {
    const s = SCAN_SECTORS[id];
    assert.ok(s, `missing sector ${id}`);
    assert.equal(s.id, id);
    assert.ok(s.code && s.shortLabel && s.gps && s.regime);
    assert.equal(typeof s.defaultDronePose.x, 'number');
    assert.equal(typeof s.defaultDronePose.y, 'number');
    assert.equal(typeof s.defaultDronePose.z, 'number');
  }
});

test('pixelFootprint and evaluateCalibration scale linearly with stride', () => {
  const K = intrinsicsFromFov(60, 320, 240);
  const f1 = pixelFootprint(5.0, K, 30);
  const f2 = pixelFootprint(5.0, K, 30, 2);
  const f4 = pixelFootprint(5.0, K, 30, 4);
  assert.ok(Math.abs(f2 - 2 * f1) <= 1e-12);
  assert.ok(Math.abs(f4 - 4 * f1) <= 1e-12);

  const plane = makeCalibrationPlane({ width: 4, height: 3, center: [0, 1.5, 0], tiltDeg: 30 });
  const camMat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.5, 5, 1];
  const depth = synthesizePlaneDepth(K, camMat, plane);
  const res1 = backProjectDepthBuffer(depth, K, camMat, { stride: 1 });
  const res2 = backProjectDepthBuffer(depth, K, camMat, { stride: 2 });
  assert.ok(res2.count < res1.count / 3);
  const ev2 = evaluateCalibration(res2.points, res2.count, plane, K, 5.0, 2);
  assert.ok(ev2.rmse <= 1e-4);
  assert.ok(ev2.errX <= 2 * ev2.footprint);
  assert.ok(ev2.errY <= 2 * ev2.footprint);
});

test('rgbaReadbackToDepth reuses pre-allocated outDepth and flips rows bottom-to-top', () => {
  const rgba = new Float32Array([
    1, 0, 0, 1, 2, 0, 0, 1,
    3, 0, 0, 1, 4, 0, 0, 1,
  ]);
  const out = new Float32Array(4);
  const res = rgbaReadbackToDepth(rgba, 2, 2, 0, out);
  assert.equal(res, out);
  assert.deepEqual([...res], [3, 4, 1, 2]);
});

test('computeDepthStats and sampleSpectralColormap handle bounds and invalid samples', () => {
  const depth = new Float32Array([0, -1, 2.5, 8.0, 150.0, 4.25]);
  const stats = computeDepthStats(depth, 100.0);
  assert.equal(stats.validCount, 3);
  assert.equal(stats.minDepth, 2.5);
  assert.equal(stats.maxDepth, 8.0);

  const emptyStats = computeDepthStats(new Float32Array([0, 0]), 100.0);
  assert.equal(emptyStats.validCount, 0);
  assert.equal(emptyStats.minDepth, 0);
  assert.equal(emptyStats.maxDepth, 0);

  const col = new Float32Array(6);
  sampleSpectralColormap(-0.5, col, 0);
  sampleSpectralColormap(1.5, col, 3);
  for (let i = 0; i < 6; i++) {
    assert.ok(col[i] >= 0 && col[i] <= 1);
  }
  assert.notDeepEqual([...col.slice(0, 3)], [...col.slice(3, 6)]);

  const K = intrinsicsFromFov(60, 320, 240);
  const p = backProject(100.5, 80.5, 6.0, K);
  const q = project(p, K);
  assert.ok(Math.abs(q.u - 100.5) <= 1e-12 && Math.abs(q.v - 80.5) <= 1e-12 && Math.abs(q.D - 6.0) <= 1e-12);
});

test('backProjectDepthBuffer matches backProject followed by transformPoint', () => {
  const K = intrinsicsFromFov(60, 32, 24);
  // Yaw, pitch and translation so every matrix element takes part.
  const camera = multiply(translation(3, -2, 7), multiply(rotationY(0.7), rotationX(-0.4)));
  const depth = Float32Array.from({ length: 32 * 24 }, (_, i) => (i % 11 === 0 ? 0 : 1 + (i % 97) * 0.31));
  for (const stride of [1, 2]) {
    const { points, count } = backProjectDepthBuffer(depth, K, camera, { stride, maxDepth: 25 });
    const expected = [];
    for (let v = 0; v < 24; v += stride) {
      for (let u = 0; u < 32; u += stride) {
        const D = depth[v * 32 + u];
        if (D > 0 && D <= 25) expected.push(...transformPoint(camera, backProject(u + 0.5, v + 0.5, D, K)));
      }
    }
    assert.equal(count * 3, expected.length);
    assert.deepEqual(points.subarray(0, count * 3), Float32Array.from(expected));
  }
});

test('resolvePipAutoVisibility auto-hides Z-Depth in compact scan mode and restores on return to cal', () => {
  // Desktop never auto-hides
  assert.deepEqual(
    resolvePipAutoVisibility({ fromMode: 'cal', toMode: 'scan', showPip: true, pipAutoHidden: false, compact: false }),
    { showPip: true, pipAutoHidden: false, changed: false },
  );
  // Mobile hides on cal -> scan and restores on scan -> cal
  const hid = resolvePipAutoVisibility({ fromMode: 'cal', toMode: 'scan', showPip: true, pipAutoHidden: false, compact: true });
  assert.deepEqual(hid, { showPip: false, pipAutoHidden: true, changed: true });
  const restored = resolvePipAutoVisibility({ fromMode: 'scan', toMode: 'cal', showPip: hid.showPip, pipAutoHidden: hid.pipAutoHidden, compact: true });
  assert.deepEqual(restored, { showPip: true, pipAutoHidden: false, changed: true });
  // Manually hidden PiP stays hidden when returning to cal
  assert.deepEqual(
    resolvePipAutoVisibility({ fromMode: 'scan', toMode: 'cal', showPip: false, pipAutoHidden: false, compact: true }),
    { showPip: false, pipAutoHidden: false, changed: false },
  );
});
