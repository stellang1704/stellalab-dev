// Jakob-Hanika (2019) reflectance upsampling: linear sRGB in [0, 1] to a smooth spectrum, via the offline LUT
// (tools/spectrum/generate_lut.py). Table layout: [max component][lightness scale][chroma (m+2)%3][chroma (m+1)%3][c0 c1 c2];
// the reflectance is sigmoid(c0 l^2 + c1 l + c2) with l in nm.
import { GRID } from './spectral.js';

const smoothstep = (x) => x * x * (3 - 2 * x);

/** Wraps the raw float32 table (an ArrayBuffer or Float32Array); its size n is inferred from the length 9 n^3. */
export function createJakobTable(data) {
  const coefficients = data instanceof Float32Array ? data : new Float32Array(data);
  const size = Math.round(Math.cbrt(coefficients.length / 9));
  if (9 * size ** 3 !== coefficients.length) throw new RangeError(`not a Jakob table: ${coefficients.length} floats`);
  const scale = Array.from({ length: size }, (_, i) => smoothstep(smoothstep(i / (size - 1))));
  return { size, coefficients, scale };
}

// Position of v on the table axis: lower cell index and fraction. Uniform axes pass scale = null.
function locate(v, size, scale) {
  const x = Math.min(Math.max(v, 0), 1);
  if (!scale) {
    const p = x * (size - 1);
    const i = Math.min(Math.floor(p), size - 2);
    return [i, p - i];
  }
  let i = 0;
  while (i < size - 2 && scale[i + 1] <= x) i++;
  return [i, (x - scale[i]) / (scale[i + 1] - scale[i])];
}

/** Trilinear lookup of the three sigmoid-polynomial coefficients for a linear sRGB colour. */
export function rgbToCoefficients(rgb, { size, coefficients, scale }) {
  const m = rgb.indexOf(Math.max(...rgb));
  const z = rgb[m];
  const [iz, tz] = locate(z, size, scale);
  const [iy, ty] = locate(rgb[(m + 2) % 3] / (z + 1e-10), size, null);
  const [ix, tx] = locate(rgb[(m + 1) % 3] / (z + 1e-10), size, null);
  const out = [0, 0, 0];
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    const w = (dz ? tz : 1 - tz) * (dy ? ty : 1 - ty) * (dx ? tx : 1 - tx);
    const base = ((((m * size) + iz + dz) * size + iy + dy) * size + ix + dx) * 3;
    for (let c = 0; c < 3; c++) out[c] += w * coefficients[base + c];
  }
  return out;
}

/** Reflectance on the 5 nm reference grid for sigmoid-polynomial coefficients. */
export function coefficientsToReflectance([c0, c1, c2]) {
  return Array.from({ length: GRID.count }, (_, i) => {
    const l = GRID.min + i * GRID.step;
    const u = c0 * l * l + c1 * l + c2;
    return 0.5 + u / (2 * Math.sqrt(1 + u * u));
  });
}

export const rgbToReflectance = (rgb, table) => coefficientsToReflectance(rgbToCoefficients(rgb, table));
