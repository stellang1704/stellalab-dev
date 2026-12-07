import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SOURCES, planck, dSeries, daylightSpd, whitePoint, xyChromaticity, cctMcCamy,
  BRADFORD, BRADFORD_INV, adaptToD65, xyzToLab, deltaE2000,
} from '../src/math/colorimetry.js';
import { xyzReference } from '../src/math/spectral.js';

const ref = JSON.parse(readFileSync(new URL('../data/reference.json', import.meta.url)));
const close = (a, b, tol, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${msg}[${i}]: ${v} vs ${b[i]}`));

// CIE published chromaticities (2 degree observer)
const PUBLISHED_XY = { A: [0.44758, 0.40745], D50: [0.34567, 0.35850], D65: [0.31272, 0.32903], F2: [0.37208, 0.37529], F11: [0.38052, 0.37713] };

test('V2: source chromaticity matches CIE published values within 0.0005', () => {
  for (const [name, xy] of Object.entries(PUBLISHED_XY)) close(xyChromaticity(whitePoint(SOURCES[name])), xy, 5e-4, name);
});

test('V2: chromaticity and McCamy CCT match colour-science for every source', () => {
  for (const [name, s] of Object.entries(ref.sources)) {
    const xy = xyChromaticity(whitePoint(SOURCES[name]));
    close(xy, s.xy, 1e-9, `${name} xy`);
    assert.ok(Math.abs(cctMcCamy(xy) - s.cctMcCamy) < 1e-6, `${name} cct`);
  }
});

test('V2: CCT is within 10 K of the nominal values (McCamy)', () => {
  const nominal = { A: 2856, D50: 5003, D65: 6504 };
  for (const [name, t] of Object.entries(nominal)) assert.ok(Math.abs(cctMcCamy(xyChromaticity(whitePoint(SOURCES[name]))) - t) < 10, name);
});

test('Planck spectra match colour-science', () => {
  for (const [t, spd] of Object.entries(ref.planck)) close(planck(Number(t)), spd, 1e-9, `planck ${t}`);
});

test('D-series spectra and chromaticity match colour-science', () => {
  for (const [t, d] of Object.entries(ref.dSeries)) {
    close(dSeries(Number(t)), d.spd, 1e-9, `D ${t}`);
    close(xyChromaticity(whitePoint(dSeries(Number(t)))), d.xy, 2e-3, `D ${t} xy`); // sampled SPD vs the xD, yD polynomial
  }
  assert.throws(() => dSeries(3999), RangeError);
});

test('daylight path switches from Planck to D-series at 4000 K', () => {
  assert.deepEqual(daylightSpd(3999), planck(3999));
  assert.deepEqual(daylightSpd(4000), dSeries(4000));
});

test('the D-series at the standard CCTs reproduces the tabulated D50 and D65 and lands on D55 and D75', () => {
  const rel = (a, b) => a.reduce((sum, v, k) => sum + Math.abs(v / a[10] - b[k] / b[10]) / (b[k] / b[10]), 0) / a.length;
  assert.ok(rel(daylightSpd(5003), SOURCES.D50) < 1e-3);
  assert.ok(rel(daylightSpd(6504), SOURCES.D65) < 1e-3);
  for (const t of [5503, 7504]) assert.ok(Math.abs(cctMcCamy(xyChromaticity(whitePoint(daylightSpd(t)))) - t) < 30, `D-series at ${t} K`); // McCamy's formula is good to a few kelvin here
});

test('Bradford matrices are inverses', () => {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const v = BRADFORD[i].reduce((s, x, k) => s + x * BRADFORD_INV[k][j], 0);
    assert.ok(Math.abs(v - (i === j ? 1 : 0)) < 1e-6);
  }
});

test('Bradford maps each source white onto the D65 white', () => {
  const d65 = whitePoint(SOURCES.D65);
  for (const name of Object.keys(SOURCES)) close(adaptToD65(whitePoint(SOURCES[name]), whitePoint(SOURCES[name])), d65, 1e-7, name);
});

for (const [name, src] of Object.entries(ref.sources)) {
  test(`${name}: Unadapted XYZ, Adapted XYZ and Lab match colour-science`, () => {
    const d65 = whitePoint(SOURCES.D65);
    for (const [sname, s] of Object.entries(src.spectra)) {
      const xyz = xyzReference(ref.spectra[sname].reflectance, SOURCES[name]);
      close(xyz, s.xyz, 1e-9, `${sname} xyz`);
      const adapted = adaptToD65(xyz, whitePoint(SOURCES[name]));
      close(adapted, s.xyzAdapted, 1e-6, `${sname} adapted`); // Bradford inverse is rounded to 7 digits
      close(xyzToLab(adapted, d65), s.labAdapted, 1e-4, `${sname} lab`);
    }
  });
}

test('CIEDE2000 matches the Sharma 2005 published pairs', () => {
  const published = [2.0425, 2.8615, 3.4412, 2.3669, 27.1492, 22.8977, 31.903, 19.4535];
  ref.deltaE2000.slice(0, 8).forEach((p, i) => assert.ok(Math.abs(deltaE2000(p.lab1, p.lab2) - published[i]) < 5e-5, `pair ${i + 1}`));
});

test('CIEDE2000 matches colour-science on random pairs and is symmetric', () => {
  for (const p of ref.deltaE2000) {
    assert.ok(Math.abs(deltaE2000(p.lab1, p.lab2) - p.de) < 1e-9);
    assert.ok(Math.abs(deltaE2000(p.lab2, p.lab1) - p.de) < 1e-9);
  }
});
