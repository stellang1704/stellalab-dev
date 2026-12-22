// Spectral colorimetry for the Spectrum pillar: CIE 1931 2 degree observer, 380-780 nm.
// Reference grid = 81 samples at 5 nm. Render grid = N equal bands; sample i joins band floor((lambda - 380) / width),
// and 780 nm joins the last band. Results are relative: a perfect white diffuser has Y = 1 (Equal luminance).
import { CMF_X, CMF_Y, CMF_Z, D65 } from './spectralData.js';

export const GRID = { min: 380, max: 780, step: 5, count: 81 };
export { D65 };

// XYZ (D65) to linear sRGB matrix (hard-coded coefficients, 7 decimal places)
const XYZ_TO_RGB = [
  [3.2404542, -1.5371385, -0.4985314],
  [-0.969266, 1.8760108, 0.041556],
  [0.0556434, -0.2040259, 1.0572252],
];

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const mul = (a, b) => a.map((v, i) => v * b[i]);

/** Scales a light source so a perfect white diffuser has Y = 1. */
export function equalLuminance(spd) {
  const k = 1 / dot(spd, CMF_Y);
  return spd.map((v) => v * k);
}

/** Relative XYZ of a reflectance under a light source on the 5 nm reference grid. */
export function xyzReference(refl, spd) {
  const k = 1 / dot(spd, CMF_Y);
  const e = mul(refl, spd);
  return [dot(e, CMF_X) * k, dot(e, CMF_Y) * k, dot(e, CMF_Z) * k];
}

function bandOf(i, n) {
  return Math.min(Math.floor((i * GRID.step) / (400 / n)), n - 1);
}

/** Per band: light source times CMFs summed over the band, and the mean reflectance. */
export function integrateBands(refl, spd, n) {
  const weight = Array.from({ length: n }, () => [0, 0, 0]);
  const rSum = new Array(n).fill(0);
  const count = new Array(n).fill(0);
  for (let i = 0; i < GRID.count; i++) {
    const b = bandOf(i, n);
    weight[b][0] += spd[i] * CMF_X[i];
    weight[b][1] += spd[i] * CMF_Y[i];
    weight[b][2] += spd[i] * CMF_Z[i];
    rSum[b] += refl[i];
    count[b]++;
  }
  return { weight, reflectance: rSum.map((s, b) => s / count[b]) };
}

/** Relative XYZ computed on the N-band render grid. */
export function xyzBands(refl, spd, n) {
  const k = 1 / dot(spd, CMF_Y);
  const { weight, reflectance } = integrateBands(refl, spd, n);
  const xyz = [0, 0, 0];
  weight.forEach((w, b) => w.forEach((v, c) => (xyz[c] += reflectance[b] * v * k)));
  return xyz;
}

export function xyzToLinearSrgb(xyz) {
  return XYZ_TO_RGB.map((row) => dot(row, xyz));
}

// Linear sRGB to XYZ (D65) matrix (hard-coded coefficients, 7 decimal places)
const RGB_TO_XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];

export function linearSrgbToXyz(rgb) {
  return RGB_TO_XYZ.map((row) => dot(row, rgb));
}
