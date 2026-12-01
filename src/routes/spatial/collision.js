import * as THREE from 'three';

/** The drone is treated as a sphere; its model reaches about 0.75 m from the origin. */
export const DRONE_RADIUS = 0.8;
/** Box the drone may fly in. The map plinths end at ±36.6 m. */
export const FLIGHT_BOUNDS = Object.freeze(new THREE.Box3(new THREE.Vector3(-45, 1.5, -45), new THREE.Vector3(45, 55, 45)));
// Shorter than the radius, so a fast move cannot jump across a thin wall.
const MAX_STEP = 0.3;

/** World-space triangles of the given meshes, each with its bounding box. */
export function collectTriangles(meshes) {
  const triangles = [];
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const { index, attributes: { position } } = mesh.geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const tri = new THREE.Triangle();
      [tri.a, tri.b, tri.c].forEach((v, k) => {
        v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
      });
      triangles.push({ tri, box: new THREE.Box3().setFromPoints([tri.a, tri.b, tri.c]) });
    }
  }
  return triangles;
}

const closest = new THREE.Vector3();

/** Distance from `point` to the nearest triangle, capped at the drone radius. */
function clearance(point, triangles) {
  let best = DRONE_RADIUS;
  for (const { tri, box } of triangles) {
    if (box.distanceToPoint(point) >= best) continue;
    best = Math.min(best, tri.closestPointToPoint(point, closest).distanceTo(point));
  }
  return best;
}

const down = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));

/**
 * Height of the first surface straight below `point`, or 0 (the map datum) if there is none.
 * `normal`, when given, receives that surface's upward direction.
 */
export function surfaceBelow(point, triangles, normal) {
  down.origin.copy(point);
  normal?.set(0, 1, 0);
  let height = 0;
  for (const { tri, box } of triangles) {
    if (box.min.x > point.x || box.max.x < point.x || box.min.z > point.z || box.max.z < point.z) continue;
    if (box.max.y <= height || box.min.y > point.y) continue;
    if (!down.intersectTriangle(tri.a, tri.b, tri.c, false, closest) || closest.y <= height) continue;
    height = closest.y;
    if (normal && tri.getNormal(normal).y < 0) normal.negate();
  }
  return height;
}

/**
 * Moves `position` by `delta` and stops short of geometry and the flight bounds. Axes are resolved
 * one at a time, so the drone slides along a wall. A drone that is already too close may only move
 * away or alongside, which lets it escape instead of sticking.
 */
export function moveWithCollision(position, delta, triangles) {
  const reach = new THREE.Box3().setFromPoints([position, position.clone().add(delta)]).expandByScalar(DRONE_RADIUS);
  const near = triangles.filter((t) => t.box.intersectsBox(reach));
  const next = new THREE.Vector3();
  for (const axis of ['x', 'y', 'z']) {
    const from = position[axis];
    // A position outside the bounds (scripted moves) is never pulled back in.
    const to = THREE.MathUtils.clamp(
      from + delta[axis],
      Math.min(FLIGHT_BOUNDS.min[axis], from),
      Math.max(FLIGHT_BOUNDS.max[axis], from),
    );
    const steps = Math.ceil(Math.abs(to - from) / MAX_STEP);
    for (let i = 1; i <= steps; i++) {
      next.copy(position)[axis] = from + ((to - from) * i) / steps;
      if (clearance(next, near) < clearance(position, near) - 1e-6) break;
      position.copy(next);
    }
  }
}
