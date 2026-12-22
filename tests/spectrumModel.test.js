import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createJakobTable } from '../src/math/jakob.js';
import {
  BASELINE_NOTE, D65_NOTE, cctControl, metamerLabel, SOURCE_NAMES, bandError, comparePatches, deContext, metamerPair, sceneColours, verifyBandConvergence, verifyBaseline, verifyChromaticity, verifyRoundTrip,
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

test('V4 lists every tabulated source (Daylight is a continuous model, not a row) with its three worst patches', () => {
  const rows = verifyBaseline();
  assert.deepEqual(rows.map((r) => r.source), SOURCE_NAMES.filter((name) => name !== 'Daylight'));
  assert.ok(rows.every((r) => r.worst.length === 3 && r.max >= r.mean));
});

const albedos = { Mat_Cloth_Measured: [0.027, 0.048, 0.309], Mat_Cloth_Upsampled: [0.027, 0.048, 0.309], Mat_Glaze: [0.005, 0.1, 0.13], Mat_ColorChecker: [1, 1, 1] };

test('sceneColours: the two cloths look the same to the RGB baseline (within the LUT round trip) but split spectrally under LED-RGB1', () => {
  const c = sceneColours({ source: 'LED-RGB1', bands: null, table, albedos });
  const { Mat_Cloth_Measured: a, Mat_Cloth_Upsampled: b } = c.materials;
  assert.ok(a.baseline.every((v, i) => Math.abs(v - b.baseline[i]) < 1.5), 'baselines differ by under 1.5 / 255');
  assert.ok(a.spectral.some((v, i) => Math.abs(v - b.spectral[i]) > 10), 'spectral colours differ clearly');
  assert.equal(c.patches.length, 24);
  assert.ok(!('Mat_ColorChecker' in c.materials), 'the chart is drawn from the 24 patches');
});

test('sceneColours: under D65 the baseline and the spectral path agree on the measured cloth', () => {
  const c = sceneColours({ source: 'D65', bands: null, table, albedos });
  assert.ok(c.materials.Mat_Cloth_Measured.de < 0.3);
  assert.throws(() => sceneColours({ source: 'D65', albedos }), /table/);
});

test('deContext builds the same tag for every scope, adaptation and grid', () => {
  const seen = new Set();
  for (const scope of ['scene', 'patches']) for (const adapted of [true, false]) for (const bands of [40, null]) {
    const tag = deContext({ scope, adapted, bands });
    assert.equal(tag, `${scope === 'scene' ? 'scene objects' : '24 patches'} · ${adapted ? 'Adapted' : 'Unadapted'} · ${bands ? `N = ${bands}` : '5 nm'}`);
    seen.add(tag);
  }
  assert.equal(seen.size, 8);
});

test('V4 note states the settings verifyBaseline really uses', () => {
  assert.equal(BASELINE_NOTE, 'V4 computed on 24 patches, Adapted (Bradford → D65), 5 nm reference.');
});

test('D65 row note matches what the baseline actually does under D65', () => {
  assert.match(D65_NOTE, /not clipped/);
  assert.match(D65_NOTE, /clamped albedo/);
  assert.ok(comparePatches({ source: 'D65', bands: null }).max < 0.5);
});

test('CCT slider is enabled only for Daylight; other sources show their own CCT', () => {
  assert.deepEqual(cctControl('Daylight', 5503, 5500.4), { enabled: true, text: '5503 K' });
  for (const s of SOURCE_NAMES.filter((n) => n !== 'Daylight')) {
    const { cct } = comparePatches({ source: s, bands: null });
    assert.deepEqual(cctControl(s, 5503, cct), { enabled: false, text: `${Math.round(cct)} K` });
  }
});

test('metamer label names the current source', () => {
  assert.equal(metamerLabel('LED-RGB1'), 'Metamer pair (A vs B), LED-RGB1');
  assert.equal(metamerLabel('F2'), 'Metamer pair (A vs B), F2');
});
