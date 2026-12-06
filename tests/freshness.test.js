import test from 'node:test';
import assert from 'node:assert/strict';
import { entryOf, stampOf } from '../src/core/freshness.js';

test('entryOf finds the hashed entry script of a built index.html', () => {
  const html = '<script type="module" crossorigin src="/assets/index-BuYWDePn.js"></script><link href="/assets/index-Cp7_3o55.css">';
  assert.equal(entryOf(html), '/assets/index-BuYWDePn.js');
});

test('entryOf ignores route chunks and the dev index.html', () => {
  assert.equal(entryOf('<script type="module" src="/src/main.js"></script>'), null);
  assert.equal(entryOf('<script src="/assets/AboutRoute-BxnTBCPE.js"></script>'), null);
});

test('stampOf reads the asset stamp and ignores pages without one', () => {
  assert.equal(stampOf('<meta name="asset-stamp" content="a1b2c3d4e5f6" />'), 'a1b2c3d4e5f6');
  assert.equal(stampOf('<meta name="viewport" content="width=device-width">'), null);
});
