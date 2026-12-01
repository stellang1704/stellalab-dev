import assert from 'node:assert/strict';
import test from 'node:test';
import { createCursorField, stepCursorField } from '../src/three/pointCursorField.js';

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// A ray down −Z from z = 9; points: on the ray, beside it at two depths on the same line of sight,
// and far away.
const points = new Float32Array([0, 0, 0, 1, 0, 0, 14 / 9, 0, -5, 40, 0, 0]);
const ray = { origin: { x: 0, y: 0, z: 9 }, direction: { x: 0, y: 0, z: -1 } };
const still = { x: 0, y: 0, z: 0 };

function run(field, seconds, fps, hover, motion = still) {
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    stepCursorField(field, 1 / fps, { points, matrix: IDENTITY, ray, focus: 9, motion, hover });
  }
  return field;
}
const at = (field, i) => [...field.offset.subarray(i * 3, i * 3 + 3)];

test('points drift away from the pointer alike on screen at any depth, then settle back', () => {
  const field = run(createCursorField(4, () => 0.5), 2, 60, 1);
  assert.deepEqual(at(field, 0), [0, 0, 0], 'a point on the ray has no direction to move in');
  const [near, deep] = [at(field, 1), at(field, 2)];
  assert.ok(near[0] > 0.1, `drifts outwards, got ${near[0]}`);
  for (const axis of [0, 1]) {
    assert.ok(Math.abs(near[axis] / 9 - deep[axis] / 14) < 1e-3, 'same displacement on screen at both depths');
  }
  assert.ok(at(field, 3).every((v) => Math.abs(v) < 1e-6), 'distant points stay put');
  run(field, 3, 60, 0);
  assert.ok([...field.offset].every((v) => Math.abs(v) < 0.01), 'returns to rest');
});

test('each point has its own falloff, so equally placed points react differently', () => {
  const draws = [0.5, 0.5, 0.5, 0.5, 0.5, 0.1, 0.9, 0.5]; // softness ×4, then spread ×4
  const field = createCursorField(4, () => draws.shift());
  const twins = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 0, 40, 0, 0]);
  for (let i = 0; i < 120; i++) {
    stepCursorField(field, 1 / 60, { points: twins, matrix: IDENTITY, ray, focus: 9, motion: still, hover: 1 });
  }
  assert.ok(at(field, 2)[0] > at(field, 1)[0] * 1.5, `${at(field, 2)[0]} vs ${at(field, 1)[0]}`);
});

test('marks the points under the pointer and lets the mark fade', () => {
  const field = createCursorField(4, () => 0.5);
  const line = new Float32Array([0, 0, 2, 0, 0, -3, 40, 0, 0, 40, 0, 0]);
  const args = { points: line, matrix: IDENTITY, ray, focus: 9, motion: still };
  stepCursorField(field, 1 / 60, { ...args, hover: 1 });
  assert.ok(field.glow[0] === 1 && field.glow[2] < 1e-6);
  stepCursorField(field, 0.5, { ...args, hover: 0 });
  assert.ok(field.glow[0] > 0.2 && field.glow[0] < 0.5, `fading, got ${field.glow[0]}`);
});

test('the motion looks the same at 60 and 144 fps and survives a long frame', () => {
  const motion = { x: 4, y: 0, z: 0 };
  const slow = run(createCursorField(4, () => 0.5), 0.25, 60, 1, motion);
  const fast = run(createCursorField(4, () => 0.5), 0.25, 144, 1, motion);
  slow.offset.forEach((v, i) => assert.ok(Math.abs(v - fast.offset[i]) < 0.03, `component ${i}: ${v} vs ${fast.offset[i]}`));
  const stalled = createCursorField(4, () => 1);
  run(stalled, 5, 10, 1, { x: 1000, y: 0, z: 0 });
  assert.ok([...stalled.offset].every((v) => Number.isFinite(v) && Math.abs(v) < 4), 'speed cap keeps it bounded');
});
