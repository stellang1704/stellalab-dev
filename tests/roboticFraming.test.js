import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { armPoints, planStationPose, START_ANGLES_DEG, STATION_DEFAULTS } from '../src/math/roboticArmFK.js';
import { frameWorkcell, openingSubject, zoomOutLimit } from '../src/routes/robotic/framing.js';

/** Frames a window the way the route does and returns a projector into its pixels. */
function open(width, height, panel) {
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 100);
  camera.setViewOffset(width, height, Math.round(panel * 0.45), -Math.round(height * 0.045), width, height);
  const area = { width, height, left: 0, right: panel ? width - panel - 40 : width, top: 66, bottom: height };
  const controls = { target: new THREE.Vector3() };
  frameWorkcell(camera, controls, area);
  const limit = zoomOutLimit(camera, controls.target, area);
  const screen = (point) => {
    const p = point.clone().project(camera);
    return [((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height];
  };
  return { area, screen, target: controls.target, camera, limit };
}

// Wide windows with the panel open, then a portrait phone.
const WINDOWS = [[1920, 908, 480], [1280, 720, 420], [2560, 1300, 480], [390, 844, 0]];

test('the opening view centres the arm and stations in the free area', () => {
  for (const [width, height, panel] of WINDOWS) {
    const { area, screen, target } = open(width, height, panel);
    const points = openingSubject().map(screen);
    const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
    const free = area.bottom - area.top;
    const above = Math.min(...ys) - area.top;
    const below = area.bottom - Math.max(...ys);
    assert.ok(Math.abs(above - below) <= 0.01 * free, `${width}x${height}: ${above.toFixed(0)} above, ${below.toFixed(0)} below`);
    assert.ok(Math.min(...xs) >= area.left && Math.max(...xs) <= area.right, `${width}x${height}: cut off at the side`);
    const fill = Math.max((Math.max(...ys) - Math.min(...ys)) / free, (Math.max(...xs) - Math.min(...xs)) / (area.right - area.left));
    assert.ok(fill > 0.5, `${width}x${height}: fills only ${(fill * 100).toFixed(0)}% of the free area`);
    // Orbiting turns about this point; the route keeps it above the table.
    assert.ok(target.y >= 0.08, `${width}x${height}: aims at ${target.y.toFixed(2)}`);
  }
});

test('moves between the default stations stay below the header', () => {
  const stations = Object.entries(STATION_DEFAULTS).map(([id, pos]) => ({ id, pos }));
  const path = [];
  let from = [...START_ANGLES_DEG];
  for (const pose of ['Reach', 'Pick', 'Inspect', 'Reach', 'Inspect', 'Pick']) {
    const { motion } = planStationPose(pose, from, stations);
    path.push(...motion);
    from = motion.at(-1);
  }
  for (const [width, height, panel] of WINDOWS) {
    const { area, screen } = open(width, height, panel);
    // 0.13 m stands for the housings around a joint; a graze on the highest swing is acceptable.
    const above = path.filter((q) => armPoints(q).some(([x, y, z]) => screen(new THREE.Vector3(x, y + 0.13, z))[1] < area.top));
    assert.ok(above.length <= 0.03 * path.length, `${width}x${height}: ${above.length} of ${path.length} samples go under the header`);
  }
});

test('zooming out stops where the whole table and the upright arm just fit', () => {
  const corners = [-2, 2].flatMap((x) => [-2, 2].map((z) => new THREE.Vector3(x, 0, z)));
  for (const [width, height, panel] of WINDOWS) {
    const { area, camera, target, limit } = open(width, height, panel);
    const opening = camera.position.distanceTo(target);
    assert.ok(limit > opening * 1.4 && limit < opening * 3, `${width}x${height}: limit ${limit.toFixed(1)} m, opening ${opening.toFixed(1)} m`);
    // Back the camera off to the limit along the same line of sight: everything is still in view.
    const direction = camera.position.clone().sub(target).normalize();
    camera.position.copy(target).addScaledVector(direction, limit);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const point of [...corners, new THREE.Vector3(0.3, 2.8, 0)]) {
      const p = point.clone().project(camera);
      const x = ((p.x + 1) / 2) * width;
      const y = ((1 - p.y) / 2) * height;
      assert.ok(x >= area.left && x <= area.right && y >= area.top && y <= area.bottom, `${width}x${height}: ${point.toArray()} at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
  }
});
