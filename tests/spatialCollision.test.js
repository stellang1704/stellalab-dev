import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DRONE_RADIUS, FLIGHT_BOUNDS, collectTriangles, moveWithCollision, surfaceBelow } from '../src/routes/spatial/collision.js';

// A 10 × 10 × 1 m slab whose underside is at y = 10 (a viaduct deck seen from below).
const slab = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 10));
slab.position.set(0, 10.5, 0);
const solids = collectTriangles([slab]);

const fly = (from, delta) => {
  const p = new THREE.Vector3(...from);
  moveWithCollision(p, new THREE.Vector3(...delta), solids);
  return p;
};

test('a long move stops short of geometry instead of jumping through it', () => {
  const p = fly([0, 40, 0], [0, -38, 0]);
  assert.ok(p.y >= 11 + DRONE_RADIUS - 1e-6 && p.y < 11 + DRONE_RADIUS + 0.4, `stopped at ${p.y}`);
});

test('the drone can fly under a deck', () => {
  assert.equal(fly([-8, 5, 0], [16, 0, 0]).x, 8);
});

test('a blocked axis does not block the others, so the drone slides', () => {
  const p = fly([-7, 10.5, 0], [4, 0, 3]);
  assert.ok(p.x <= -5 - DRONE_RADIUS + 1e-6);
  assert.equal(p.z, 3);
});

test('a drone that is too close can only move away', () => {
  assert.equal(fly([-5.4, 10.5, 0], [0.2, 0, 0]).x, -5.4);
  assert.ok(fly([-5.4, 10.5, 0], [-2, 0, 0]).x < -7);
});

test('the surface below is the first one under the drone', () => {
  assert.equal(surfaceBelow(new THREE.Vector3(1, 30, 2), solids), 11);
  assert.equal(surfaceBelow(new THREE.Vector3(1, 5, 2), solids), 0); // under the deck
  assert.equal(surfaceBelow(new THREE.Vector3(20, 30, 2), solids), 0);
  const normal = new THREE.Vector3();
  surfaceBelow(new THREE.Vector3(1, 30, 2), solids, normal);
  assert.deepEqual(normal.toArray().map(Math.round), [0, 1, 0]);
});

test('flight stays inside the bounds', () => {
  assert.equal(fly([40, 20, 0], [30, 90, 0]).x, FLIGHT_BOUNDS.max.x);
  assert.equal(fly([40, 20, 0], [0, 90, 0]).y, FLIGHT_BOUNDS.max.y);
  assert.equal(fly([0, 5, 20], [0, -30, 0]).y, FLIGHT_BOUNDS.min.y);
});
