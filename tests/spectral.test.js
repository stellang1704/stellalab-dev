import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { D65, equalLuminance, xyzReference, xyzBands, xyzToLinearSrgb } from '../src/math/spectral.js';

const ref = JSON.parse(readFileSync(new URL('../data/reference.json', import.meta.url)));
const close = (a, b, tol, msg) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${msg}[${i}]: ${v} vs ${b[i]}`));

for (const [name, s] of Object.entries(ref.spectra)) {
  test(`${name}: 5 nm XYZ matches colour-science`, () => {
    close(xyzReference(s.reflectance, D65), s.xyz, 1e-9, 'xyz');
  });

  test(`${name}: linear sRGB matches colour-science (colour-science rounds the matrix to 4 digits)`, () => {
    close(xyzToLinearSrgb(s.xyz), s.linearSrgb, 2e-4, 'rgb');
  });

  for (const n of ref.bandCounts) {
    test(`${name}: ${n}-band XYZ matches the numpy band sum`, () => {
      close(xyzBands(s.reflectance, D65, n), s.xyzBands[n], 1e-9, `xyz@${n}`);
    });
  }
}

test('white diffuser has Y = 1 and equal luminance keeps it there', () => {
  const white = ref.spectra.white.reflectance;
  const scaled = equalLuminance(D65.map((v) => v * 7.3));
  assert.ok(Math.abs(xyzReference(white, scaled)[1] - 1) < 1e-12);
  assert.ok(Math.abs(xyzBands(white, scaled, 16)[1] - 1) < 1e-12);
});

test('more bands never increase the error against the 5 nm reference (smooth spectrum)', () => {
  const s = ref.spectra.green550;
  const err = (n) => Math.hypot(...xyzBands(s.reflectance, D65, n).map((v, i) => v - s.xyz[i]));
  assert.ok(err(40) < err(16) && err(16) < err(4));
});
