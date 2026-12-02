import * as THREE from 'three';
import { armPoints, START_ANGLES_DEG, STATION_DEFAULTS } from '../../math/roboticArmFK.js';

/** Opening view direction: mostly along +X, which faces the open side of the arm in its starting pose. */
const DIRECTION = new THREE.Vector3().setFromSphericalCoords(1, (60 * Math.PI) / 180, (70 * Math.PI) / 180);
/**
 * Share of the free height the arm and stations take. The rest is split evenly above and below, which
 * leaves room overhead for moves between stations.
 */
const FILL = 0.55;
/** Least room kept at either side, as a share of the free width. */
const SIDE_MARGIN = 0.08;

/** A ring of points around a vertical axis, standing in for the width of a part. */
const around = (x, y, z, radius) => [0, 1, 2, 3].map((i) => {
  const a = (i * Math.PI) / 2;
  return new THREE.Vector3(x + radius * Math.cos(a), y, z + radius * Math.sin(a));
});

/** What the opening view is centred on: the arm in its starting pose and the three stations. */
export function openingSubject() {
  return [
    ...around(0, 0, 0, 0.45), // base
    ...armPoints(START_ANGLES_DEG).flatMap(([x, y, z]) => around(x, y + 0.12, z, 0.18)),
    ...Object.values(STATION_DEFAULTS).flatMap(([x, y, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, y + 0.1, z)]),
  ];
}

/** Bisects a monotonic predicate: the smallest value in [low, high] for which it holds. */
function leastWhere(low, high, holds) {
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (holds(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** Places the camera for `subject` so that it sits in the middle of `area`, as near as `fits` allows. */
function frameSubject(camera, controls, area, subject, fits) {
  const point = new THREE.Vector3();
  /** Screen bounds of the subject with the camera `distance` from a target at height `targetY`. */
  const look = (targetY, distance) => {
    controls.target.set(0, targetY, 0);
    camera.position.copy(DIRECTION).multiplyScalar(distance).add(controls.target);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    const box = new THREE.Box2();
    const screen = new THREE.Vector2();
    for (const p of subject) {
      point.copy(p).project(camera);
      box.expandByPoint(screen.set(((point.x + 1) / 2) * area.width, ((1 - point.y) / 2) * area.height));
    }
    return box;
  };
  const middle = (area.top + area.bottom) / 2;
  // Aiming higher moves the subject down the screen.
  const aimAt = (distance) => leastWhere(-2, 3, (y) => {
    const box = look(y, distance);
    return (box.min.y + box.max.y) / 2 >= middle;
  });
  const distance = leastWhere(1, 30, (d) => fits(look(aimAt(d), d)));
  look(aimAt(distance), distance);
  return distance;
}

/**
 * Points the camera so that the arm and stations sit in the middle of the window below the header and
 * beside the panel. The table runs out of frame: showing all of it would make the arm small.
 */
export function frameWorkcell(camera, controls, area) {
  const inset = (area.right - area.left) * SIDE_MARGIN;
  return frameSubject(camera, controls, area, openingSubject(), (box) =>
    box.max.y - box.min.y <= (area.bottom - area.top) * FILL &&
    box.min.x >= area.left + inset && box.max.x <= area.right - inset);
}

/** The whole table and the upright arm: the most the view ever needs to show. */
const WHOLE_WORKCELL = [
  ...[-2, 2].flatMap((x) => [-2, 2].flatMap((z) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.9, -0.74, z * 0.9)])),
  new THREE.Vector3(0.3, 2.8, 0),
];
/** Share of the free area kept clear at each edge when the whole workcell is shown. */
const WHOLE_MARGIN = 0.03;

/**
 * How far the camera may sit from `target`, on its present line of sight, before the whole table and the
 * upright arm are in view. Further out only adds empty floor, fog and a tiny arm.
 */
export function zoomOutLimit(camera, target, area) {
  const probe = camera.clone();
  const direction = camera.position.clone().sub(target).normalize();
  const point = new THREE.Vector3();
  const insetX = (area.right - area.left) * WHOLE_MARGIN;
  const insetY = (area.bottom - area.top) * WHOLE_MARGIN;
  return leastWhere(1, 40, (distance) => {
    probe.position.copy(target).addScaledVector(direction, distance);
    probe.lookAt(target);
    probe.updateMatrixWorld();
    return WHOLE_WORKCELL.every((p) => {
      point.copy(p).project(probe);
      const x = ((point.x + 1) / 2) * area.width;
      const y = ((1 - point.y) / 2) * area.height;
      return x >= area.left + insetX && x <= area.right - insetX && y >= area.top + insetY && y <= area.bottom - insetY;
    });
  });
}

/** Keeps orbit target and camera above the y = 0 optical breadboard surface. */
export function clampOrbitToTable(camera, controls, minCameraY = 0.08) {
  if (controls.target.y < minCameraY) controls.target.y = minCameraY;
  const dist = Math.max(camera.position.distanceTo(controls.target), 1e-4);
  controls.maxPolarAngle = Math.acos(THREE.MathUtils.clamp((minCameraY - controls.target.y) / dist, -1, 1));
}
