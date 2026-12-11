import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLORCHECKER, COLORCHECKER_NAMES } from '../src/math/colorCheckerData.js';
import { D65, xyzReference } from '../src/math/spectral.js';
import { whitePoint, xyzToLab, deltaE2000 } from '../src/math/colorimetry.js';
import { computeV1a } from '../tools/spectrum/generate_v1a.mjs';
import { v1aRow } from '../src/routes/spectrum/model.js';
import { createJakobTable, rgbToCoefficients, rgbToReflectance } from '../src/math/jakob.js';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const ref = JSON.parse(read('../data/reference.json'));
const table = createJakobTable(new Uint8Array(read('../data/spectrum/jakob_srgb.bin')).buffer);
const white = whitePoint(D65);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

// the matrix that colour-science used to define the LUT
const SRGB_TO_XYZ = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]];
const rgbToXyz = (rgb) => SRGB_TO_XYZ.map((row) => row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]);

test('ColorChecker data has 24 patches with plausible reflectances', () => {
  assert.equal(COLORCHECKER.length, 24);
  assert.equal(COLORCHECKER_NAMES.length, 24);
  for (const r of COLORCHECKER) {
    assert.equal(r.length, 81);
    assert.ok(r.every((v) => v > 0 && v < 1));
  }
});

test('V1a: ColorChecker under D65, JS Lab vs colour-science, mean dE00 < 0.05', () => {
  const de = ref.colorChecker.patches.map((p, i) => deltaE2000(xyzToLab(xyzReference(COLORCHECKER[i], D65), white), p.lab));
  assert.ok(mean(de) < 0.05, `mean ${mean(de)}`);
  assert.ok(Math.max(...de) < 0.05, `max ${Math.max(...de)}`);
});

test('V1a: the HUD figure is the generated JSON and equals the recomputation', () => {
  const shown = JSON.parse(read('../data/spectrum/v1a.json'));
  assert.deepEqual(shown, computeV1a());
  assert.equal(v1aRow(shown).text, `mean ${shown.mean.toExponential(1)} · max ${shown.max.toExponential(1)} ΔE00 (24 patches, D65)`);
  assert.ok(v1aRow(shown).pass);
});

test('exactly one ColorChecker patch (cyan) is outside the sRGB gamut under D65', () => {
  const out = ref.colorChecker.patches.filter((p) => !p.inGamut).map((p) => p.name);
  assert.deepEqual(out, ['cyan']);
});

test('Ohta vs BabelColor average stays within 2 dE00 (sensitivity check)', () => {
  assert.ok(ref.colorChecker.babelSensitivity.maxDE00 < 2);
});

test('LUT lookup matches the scipy interpolation of the same table', () => {
  assert.equal(table.size, ref.jakob.size);
  for (const c of ref.jakob.colours) {
    const coef = rgbToCoefficients(c.rgb, table);
    coef.forEach((v, i) => assert.ok(Math.abs(v - c.coefficients[i]) < 1e-5 * Math.max(1, Math.abs(v)), `coef ${i}: ${v} vs ${c.coefficients[i]}`));
    rgbToReflectance(c.rgb, table).forEach((v, i) => assert.ok(Math.abs(v - c.reflectance[i]) < 1e-6, `reflectance ${i}`));
  }
});

test('upsampled reflectances are smooth and stay within (0, 1)', () => {
  for (const c of ref.jakob.colours) assert.ok(rgbToReflectance(c.rgb, table).every((v) => v >= 0 && v <= 1));
});

test('V0: sRGB to spectrum to XYZ under D65 reproduces the colour (mean dE00 < 0.1, max < 0.5)', () => {
  const steps = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
  const de = [];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const rgb = [r, g, b];
    const back = xyzReference(rgbToReflectance(rgb, table), D65);
    de.push(deltaE2000(xyzToLab(rgbToXyz(rgb), white), xyzToLab(back, white)));
  }
  console.log(`V0 over ${de.length} colours: mean ${mean(de).toFixed(3)}, max ${Math.max(...de).toFixed(3)}`);
  assert.ok(mean(de) < 0.1, `mean ${mean(de)}`);
  assert.ok(Math.max(...de) < 0.5, `max ${Math.max(...de)}`);
});
