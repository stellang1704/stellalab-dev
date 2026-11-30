import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backProjectDepthBuffer, evaluateCalibration, intrinsicsFromFov, makeCalibrationPlane,
  opticalToRayDepth, pointToPlaneRMSE, project, synthesizePlaneDepth,
} from '../src/math/spatialImagingMath.js';
import { CAL_RANGE, SENSOR } from '../src/routes/spatial/constants.js';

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
