import test from 'node:test';
import assert from 'node:assert/strict';
import { getBackdropHex, resolveInitialTheme } from '../src/core/theme.js';

test('resolveInitialTheme defaults to light unless explicitly stored as dark', () => {
  assert.equal(resolveInitialTheme(null), 'light');
  assert.equal(resolveInitialTheme(undefined), 'light');
  assert.equal(resolveInitialTheme('light'), 'light');
  assert.equal(resolveInitialTheme('invalid'), 'light');
  assert.equal(resolveInitialTheme('dark'), 'dark');
});

test('getBackdropHex maps light and dark themes to canonical 3D canvas colors', () => {
  assert.equal(getBackdropHex('light'), 0xf8f8f8);
  assert.equal(getBackdropHex('dark'), 0x141416);
});
