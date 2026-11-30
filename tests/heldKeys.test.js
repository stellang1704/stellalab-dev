import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeldKeys } from '../src/core/heldKeys.js';

const fire = (target, type, props = {}) => target.dispatchEvent(Object.assign(new Event(type), props));

test('held keys are released on keyup and when the window loses focus', () => {
  const target = new EventTarget();
  const { keys, dispose } = createHeldKeys({ target });
  fire(target, 'keydown', { code: 'KeyW' });
  fire(target, 'keydown', { code: 'KeyD' });
  fire(target, 'keyup', { code: 'KeyD' });
  assert.deepEqual([...keys], ['KeyW']);
  fire(target, 'blur');
  assert.equal(keys.size, 0);
  dispose();
  fire(target, 'keydown', { code: 'KeyW' });
  assert.equal(keys.size, 0);
});
