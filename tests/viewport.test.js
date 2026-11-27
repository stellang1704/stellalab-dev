import test from 'node:test';
import assert from 'node:assert/strict';
import { cappedDpr, clientToNdc } from '../src/core/viewport.js';
import { applyHudViewOffset, isCompactOrPortrait, setHudCollapsed } from '../src/core/ui.js';

test('cappedDpr clamps devicePixelRatio to [1, max] and guards invalid values', () => {
  assert.equal(cappedDpr(1), 1);
  assert.equal(cappedDpr(1.25), 1.25);
  assert.equal(cappedDpr(2), 2);
  assert.equal(cappedDpr(3), 2);
  assert.equal(cappedDpr(2.5, 1.5), 1.5);
  assert.equal(cappedDpr(0), 1);
  assert.equal(cappedDpr(-2), 1);
  assert.equal(cappedDpr(Number.NaN), 1);
  assert.equal(cappedDpr(Number.POSITIVE_INFINITY), 1);
});

test('clientToNdc maps client coordinates relative to element rect', () => {
  const fullRect = { left: 0, top: 0, width: 1000, height: 500 };
  assert.deepEqual(clientToNdc(500, 250, fullRect), { x: 0, y: 0 });
  assert.deepEqual(clientToNdc(0, 0, fullRect), { x: -1, y: 1 });
  assert.deepEqual(clientToNdc(1000, 500, fullRect), { x: 1, y: -1 });

  const offsetRect = { left: 100, top: 60, width: 800, height: 400 };
  assert.deepEqual(clientToNdc(500, 260, offsetRect), { x: 0, y: 0 });

  assert.deepEqual(clientToNdc(10, 10, { left: 0, top: 0, width: 0, height: 400 }), { x: 0, y: 0 });
  assert.deepEqual(clientToNdc(10, 10, null), { x: 0, y: 0 });
});

test('setHudCollapsed syncs class, ARIA attributes, and tooltip label', () => {
  const classes = new Set();
  const attrs = new Map();
  const tip = { textContent: 'Minimize HUD' };
  const toggle = {
    setAttribute(k, v) {
      attrs.set(k, v);
    },
    querySelector(sel) {
      return sel === '.hud-toggle-tip' ? tip : null;
    },
  };
  const shell = {
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
        return classes.has(name);
      },
    },
    querySelector(sel) {
      return sel === '.hud-toggle' ? toggle : null;
    },
  };

  assert.equal(setHudCollapsed(shell, true), true);
  assert.equal(classes.has('is-collapsed'), true);
  assert.equal(attrs.get('aria-expanded'), 'false');
  assert.equal(attrs.get('aria-label'), 'Expand HUD');
  assert.equal(tip.textContent, 'Expand HUD');

  assert.equal(setHudCollapsed(shell, false), false);
  assert.equal(classes.has('is-collapsed'), false);
  assert.equal(attrs.get('aria-expanded'), 'true');
  assert.equal(attrs.get('aria-label'), 'Minimize HUD');
  assert.equal(tip.textContent, 'Minimize HUD');
});

test('isCompactOrPortrait and applyHudViewOffset keep mobile and portrait viewports centered', () => {
  assert.equal(isCompactOrPortrait(390, 844), true);
  assert.equal(isCompactOrPortrait(900, 600), true);
  assert.equal(isCompactOrPortrait(1080, 1920), true);
  assert.equal(isCompactOrPortrait(1440, 900), false);

  const calls = [];
  const camera = { setViewOffset: (...args) => calls.push(args) };
  const makeRoot = (collapsed) => ({
    querySelector(sel) {
      if (sel === '.hud-shell') return { classList: { contains: (c) => c === 'is-collapsed' && collapsed } };
      if (sel === '.panel.case') return { getBoundingClientRect: () => ({ width: 480 }) };
      return null;
    },
  });

  applyHudViewOffset(camera, makeRoot(false), 1080, 1920);
  applyHudViewOffset(camera, makeRoot(false), 768, 1024);
  applyHudViewOffset(camera, makeRoot(true), 1440, 900);
  applyHudViewOffset(camera, makeRoot(false), 1440, 900);

  assert.deepEqual(calls[0], [1080, 1920, 0, -86, 1080, 1920]);
  assert.deepEqual(calls[1], [768, 1024, 0, -46, 768, 1024]);
  assert.deepEqual(calls[2], [1440, 900, 0, -41, 1440, 900]);
  assert.deepEqual(calls[3], [1440, 900, 216, -41, 1440, 900]);
});
