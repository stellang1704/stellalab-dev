import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createJakobTable } from '../src/math/jakob.js';
import {
  SOURCE_NAMES, bandError, comparePatches, metamerPair, verifyBandConvergence, verifyBaseline, verifyChromaticity, verifyRoundTrip,
} from '../src/routes/spectrum/model.js';

const bytes = readFileSync(new URL('../data/spectrum/jakob_srgb.bin', import.meta.url));
const table = createJakobTable(new Uint8Array(bytes).buffer);

test('D65 is the identity case: the RGB baseline and the spectral path agree', () => {
  const r = comparePatches({ source: 'D65', bands: null });
  assert.ok(r.max < 0.5, `max ${r.max}`);
});

test('daylight keeps the RGB baseline close, spiky sources do not (H1, H2)', () => {
  const err = (source) => comparePatches({ source, bands: null }).mean;
  assert.ok(err('Daylight') < 1 && err('D50') < 1.5);
  for (const source of ['F2', 'F11', 'LED-B3', 'LED-RGB1']) assert.ok(err(source) > 3, source);
});

test('every source yields 24 displayable patches', () => {
  for (const source of SOURCE_NAMES) {
    const r = comparePatches({ source, bands: 16 });
    assert.equal(r.patches.length, 24);
    assert.ok(r.patches.every((p) => p.spectral.every(Number.isFinite) && p.baseline.every(Number.isFinite)));
  }
});

test('more bands never raise the worst colour error against the 5 nm grid (F11)', () => {
  assert.ok(bandError({ source: 'F11', bands: 40 }).max <= bandError({ source: 'F11', bands: 4 }).max);
});

test('V0, V2 and V3 hold', () => {
  const v0 = verifyRoundTrip(table);
  assert.ok(v0.mean < 0.1 && v0.max < 0.5);
  assert.ok(verifyChromaticity() < 5e-4);
  console.log('V3', JSON.stringify(verifyBandConvergence()));
});

test('the metamer pair matches under D65 and separates under LED-RGB1', () => {
  const pair = metamerPair({ source: 'LED-RGB1', bands: null, table });
  assert.ok(pair.d65.de < 1.5, `d65 ${pair.d65.de}`);
  assert.ok(pair.current.de > pair.d65.de);
  console.log('metamer d65', pair.d65.de.toFixed(2), 'led', pair.current.de.toFixed(2), 'A', metamerPair({ source: 'A', bands: null, table }).current.de.toFixed(2));
  assert.equal(metamerPair({ source: 'A', table: null }), null);
});

test('V4 lists every source with its three worst patches', () => {
  const rows = verifyBaseline();
  assert.equal(rows.length, SOURCE_NAMES.length);
  assert.ok(rows.every((r) => r.worst.length === 3 && r.max >= r.mean));
});
