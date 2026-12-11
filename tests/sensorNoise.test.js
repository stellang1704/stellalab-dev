import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SENSOR_NOISE, applySensorNoise, backProjectDepthBuffer, evaluateCalibration, intrinsicsFromFov, makeCalibrationPlane,
  noisyPointToPlaneRMSE, synthesizePlaneDepth,
} from '../src/math/spatialImagingMath.js';
import { SENSOR } from '../src/routes/spatial/constants.js';

const K = intrinsicsFromFov(SENSOR.FOV, SENSOR.W, SENSOR.H);
const scene = (distance, tiltDeg) => {
  const camera = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, distance, 1];
  const plane = makeCalibrationPlane({ tiltDeg });
  return { camera, plane, depth: synthesizePlaneDepth(K, camera, plane) };
};
const noisy = (d, tilt) => { const s = scene(d, tilt); return noisyPointToPlaneRMSE(s.depth, K, s.camera, s.plane); };

test('the same seed gives the same noisy depth', () => {
  const { depth } = scene(5, 0);
  assert.deepEqual(applySensorNoise(depth), applySensorNoise(depth));
  assert.notDeepEqual(applySensorNoise(depth), applySensorNoise(depth, { seed: 1 }));
});

test('depth is quantized to the 16-bit step and empty pixels stay empty', () => {
  const depth = Float32Array.from([0, 2.0004, 5.1234]);
  const out = applySensorNoise(depth, { k: 0 });
  assert.equal(out[0], 0);
  for (const v of out.slice(1)) assert.ok(Math.abs(v / SENSOR_NOISE.step - Math.round(v / SENSOR_NOISE.step)) < 1e-9);
  assert.ok(Math.abs(out[1] - 2.0) <= SENSOR_NOISE.step / 2 + 1e-9);
  assert.equal(SENSOR_NOISE.step * (2 ** SENSOR_NOISE.bits - 1), 65.535);
});

test('sigma scales with distance squared', () => {
  const sigma = (z) => {
    const d = new Float32Array(20000).fill(z);
    const o = applySensorNoise(d, { step: 1e-9, bits: 40 });
    const m = o.reduce((s, v) => s + v, 0) / o.length;
    return Math.sqrt(o.reduce((s, v) => s + (v - m) ** 2, 0) / o.length);
  };
  assert.ok(Math.abs(sigma(2) / (SENSOR_NOISE.k * 4) - 1) < 0.05);
  assert.ok(Math.abs(sigma(8) / sigma(4) - 4) < 0.2);
});

test('noisy RMSE is non-zero and grows about 4x when the target distance doubles (0 and 30 degrees)', () => {
  for (const tilt of [0, 30]) {
    const near = noisy(4.5, tilt);
    const far = noisy(9, tilt);
    assert.ok(near > 1e-3, `noisy RMSE ${near} at ${tilt}°`);
    assert.ok(far / near > 3.3 && far / near < 4.4, `ratio ${far / near} at ${tilt}°`);
  }
});

test('noise off leaves the clean evaluation exactly as it was', () => {
  const { camera, plane, depth } = scene(5, 30);
  const before = depth.slice();
  const bp = backProjectDepthBuffer(depth, K, camera);
  const clean = evaluateCalibration(bp.points, bp.count, plane, K, 5);
  noisyPointToPlaneRMSE(depth, K, camera, plane);
  assert.deepEqual(depth, before);
  const again = backProjectDepthBuffer(depth, K, camera);
  assert.equal(evaluateCalibration(again.points, again.count, plane, K, 5).rmse, clean.rmse);
  assert.ok(clean.rmse < 1e-4);
});
