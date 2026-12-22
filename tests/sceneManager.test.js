import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SceneManager } from '../src/core/SceneManager.js';

function makeStubManager() {
  const calls = { loops: [], clears: 0, clearHex: null };
  const sm = Object.create(SceneManager.prototype);
  sm.renderer = {
    domElement: { clientWidth: 1280, clientHeight: 800 },
    setPixelRatio() {},
    setSize() {},
    setRenderTarget() {},
    setClearColor(c) { calls.clearHex = c.getHex(); },
    clear() { calls.clears += 1; },
    setAnimationLoop(fn) { calls.loops.push(fn ? 'start' : 'stop'); },
  };
  sm.view = null;
  sm._looping = false;
  sm._backdrop = false;
  sm._offBackdropTheme = null;
  sm._backdropColor = new THREE.Color();
  sm._last = 0;
  sm._frameWaiters = [];
  return { sm, calls };
}

test('SceneManager.setBackdrop paints theme clear color, repaints on resize, and stops idle animation loop', () => {
  const { sm, calls } = makeStubManager();

  sm.setView({ scene: {}, camera: {} });
  assert.deepEqual(calls.loops, ['start']);

  sm.setBackdrop();
  assert.equal(sm.view, null);
  assert.equal(sm._backdrop, true);
  assert.deepEqual(calls.loops, ['start', 'stop']);
  assert.equal(calls.clearHex, 0xf8f8f8);
  assert.equal(calls.clears, 1);

  sm.resize();
  assert.equal(calls.clears, 2);

  sm.setView({ scene: {}, camera: {} });
  assert.equal(sm._backdrop, false);
  assert.deepEqual(calls.loops, ['start', 'stop', 'start']);

  sm.pause();
  assert.equal(sm._looping, false);
  assert.notEqual(sm.view, null);
  assert.deepEqual(calls.loops, ['start', 'stop', 'start', 'stop']);
  assert.equal(calls.clears, 2);

  sm.clearView();
  assert.equal(sm.view, null);
  assert.deepEqual(calls.loops, ['start', 'stop', 'start', 'stop']);
});

test('SceneManager.firstFrame resolves after the view has rendered, and at once when there is nothing to draw', async () => {
  const { sm } = makeStubManager();
  sm._start = sm._last = 0;
  sm._fpsAcc = 0;
  sm._fpsFrames = 0;
  await sm.firstFrame(); // no view: immediate

  let rendered = false;
  globalThis.requestAnimationFrame = (cb) => setImmediate(cb);
  sm.renderer.render = () => { rendered = true; };
  sm.view = { scene: {}, camera: {}, update() {} };
  sm._looping = true;
  let resolvedBeforeRender = true;
  const waiting = sm.firstFrame().then(() => { resolvedBeforeRender = !rendered; });
  sm._tick();
  await waiting;
  delete globalThis.requestAnimationFrame;
  assert.equal(resolvedBeforeRender, false);
});
