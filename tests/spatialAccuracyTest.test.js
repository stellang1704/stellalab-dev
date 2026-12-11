import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backProjectDepthBuffer, evaluateCalibration, intrinsicsFromFov, makeCalibrationPlane,
  opticalToRayDepth, pointToPlaneRMSE, project, synthesizePlaneDepth,
} from '../src/math/spatialImagingMath.js';
import { CAL_RANGE, SENSOR } from '../src/routes/spatial/constants.js';
import { formatRmse, formatSpan } from '../src/routes/spatial/metricRows.js';

const K = intrinsicsFromFov(SENSOR.FOV, SENSOR.W, SENSOR.H);

test('every reachable target pose stays in view, passes with optical-axis depth and fails with ray length', () => {
  for (let distance = CAL_RANGE.minDist; distance <= CAL_RANGE.maxDist; distance += 0.5) {
    for (let tiltDeg = -CAL_RANGE.maxTilt; tiltDeg <= CAL_RANGE.maxTilt; tiltDeg += 10) {
      const pose = `${distance} m, ${tiltDeg}°`;
      const camera = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, distance, 1];
      const plane = makeCalibrationPlane({ tiltDeg });
      for (const su of [-1, 1]) {
        for (const sv of [-1, 1]) {
          const corner = [0, 1, 2].map((i) => (su * plane.axisU[i] * plane.width) / 2 + (sv * plane.axisV[i] * plane.height) / 2);
          const { u, v } = project([corner[0], corner[1], corner[2] - distance], K);
          assert.ok(u >= 0 && u <= K.width && v >= 0 && v <= K.height, `corner out of view at ${pose}`);
        }
      }
      const depth = synthesizePlaneDepth(K, camera, plane);
      const correct = backProjectDepthBuffer(depth, K, camera);
      const ev = evaluateCalibration(correct.points, correct.count, plane, K, distance);
      assert.ok(ev.rmse <= 1e-4, `RMSE ${ev.rmse} at ${pose}`);
      assert.ok(ev.errX <= 2 * ev.footprint && ev.errY <= 2 * ev.footprint, `span error at ${pose}`);
      const wrong = backProjectDepthBuffer(opticalToRayDepth(depth, K), K, camera);
      assert.ok(pointToPlaneRMSE(wrong.points, wrong.count, plane) > 0.01, `wrong depth not detected at ${pose}`);
    }
  }
});

test('formatRmse uses scientific notation and explains round-off zeros', () => {
  assert.equal(formatRmse(3.21e-6), '3.2e-6 m');
  assert.equal(formatRmse(1.3e-7), '1.3e-7 m');
  assert.match(formatRmse(0), /round-off/);
});

test('formatSpan shows sign, relative error, footprint and resolution', () => {
  assert.equal(
    formatSpan({ measured: 3.9693, truth: 4, footprint: 0.0241, resolution: [320, 240] }),
    '3.9693 m · −0.8 % · within about 1 pixel footprint (0.024 m) per edge at 320×240',
  );
  assert.match(formatSpan({ measured: 4.1, truth: 4, footprint: 0.0241, resolution: [320, 240] }), /\+2\.5 % · beyond 1/);
});

test('lateral error stays within one pixel footprint per edge and the bound shrinks with resolution', () => {
  // The error itself is not monotone (it depends on how pixel centres meet the target edge), so the bound is what must shrink.
  for (const tiltDeg of [0, 30]) {
    let previous = Infinity;
    for (const [w, h] of [[80, 60], [160, 120], [320, 240], [640, 480], [1280, 960]]) {
      const Kr = intrinsicsFromFov(SENSOR.FOV, w, h);
      const camera = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 5, 1];
      const plane = makeCalibrationPlane({ tiltDeg });
      const bp = backProjectDepthBuffer(synthesizePlaneDepth(Kr, camera, plane), Kr, camera);
      const ev = evaluateCalibration(bp.points, bp.count, plane, Kr, 5);
      assert.ok(ev.errX <= 2 * ev.footprint && ev.errY <= 2 * ev.footprint, `${w}x${h} at ${tiltDeg}°`);
      assert.ok(ev.footprint < previous, `${w}x${h}`);
      previous = ev.footprint;
    }
  }
});
