import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/core/Router.js';

test('Router.normalize redirects /home (case-insensitive) and empty paths to /', () => {
  assert.equal(Router.normalize(''), '/');
  assert.equal(Router.normalize('/'), '/');
  assert.equal(Router.normalize('/home'), '/');
  assert.equal(Router.normalize('/HOME/'), '/');
  assert.equal(Router.normalize('/lightspace/'), '/lightspace');
});
