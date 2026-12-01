import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { thinEdges } from '../src/routes/spatial/hologram.js';

const lines = (...pairs) => new THREE.BufferGeometry().setFromPoints(pairs.flat().map((p) => new THREE.Vector3(...p)));
const count = (geometry) => geometry.attributes.position.count / 2;

test('side-by-side edges merge into the longest one', () => {
  const bevel = lines([[0, 0, 0], [4, 0, 0]], [[0.1, 0.2, 0], [3.9, 0.2, 0]]);
  const thin = thinEdges(bevel, 0.3);
  assert.equal(count(thin), 1);
  assert.equal(thin.attributes.position.getX(1), 4);
});

test('edges that are apart, crossing or running on stay', () => {
  const kept = lines(
    [[0, 0, 0], [4, 0, 0]],
    [[0, 1, 0], [4, 1, 0]], // parallel but farther than the gap
    [[2, -0.1, 0], [2, 0.1, 0]], // crossing
    [[4, 0, 0], [5, 0, 0]], // the next piece of the same outline
  );
  assert.equal(count(thinEdges(kept, 0.3)), 4);
});
