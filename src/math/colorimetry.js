// Light sources, the daylight path, Bradford adaptation, Lab and CIEDE2000 for the Spectrum pillar.
// Pairs with spectral.js; everything is relative (white diffuser Y = 1).
import { S0, S1, S2, SOURCES, CMF_Y } from './spectralData.js';
import { GRID, xyzReference } from './spectral.js';

export { SOURCES };

const C2 = 1.4388e-2; // second radiation constant (m K), the value that defines CIE illuminant A and D65 = 6504 K
const wavelengths = Array.from({ length: GRID.count }, (_, i) => GRID.min + i * GRID.step);
const ONES = new Array(GRID.count).fill(1);
const normaliseY = (spd) => {
  const k = 1 / spd.reduce((s, v, i) => s + v * CMF_Y[i], 0);
  return spd.map((v) => v * k);
};

/** Blackbody spectrum at temperature t (K) on the reference grid, scaled to a white-diffuser Y of 1. */
export function planck(t) {
  return normaliseY(wavelengths.map((nm) => { const l = nm * 1e-9; return l ** -5 / (Math.exp(C2 / (l * t)) - 1); }));
}

/** CIE D-series spectrum for a correlated colour temperature in 4000-25000 K, scaled to Y = 1. */
export function dSeries(t) {
  if (t < 4000 || t > 25000) throw new RangeError(`D-series is defined for 4000-25000 K, got ${t}`);
  const xD = t <= 7000
    ? 0.244063 + 0.09911e3 / t + 2.9678e6 / t ** 2 - 4.607e9 / t ** 3
    : 0.23704 + 0.24748e3 / t + 1.9018e6 / t ** 2 - 2.0064e9 / t ** 3;
  const yD = -3 * xD ** 2 + 2.87 * xD - 0.275;
  const d = 0.0241 + 0.2562 * xD - 0.7341 * yD;
  const m1 = Math.round(1000 * (-1.3515 - 1.7703 * xD + 5.9114 * yD) / d) / 1000; // CIE rounds M1 and M2 to 3 decimals
  const m2 = Math.round(1000 * (0.03 - 31.4424 * xD + 30.0717 * yD) / d) / 1000;
  return normaliseY(S0.map((v, i) => v + m1 * S1[i] + m2 * S2[i]));
}

/** Daylight path, step 2: Planckian below 4000 K, CIE D-series from 4000 K (a small known switch at 4000 K). */
export const daylightSpd = (t) => (t < 4000 ? planck(t) : dSeries(Math.min(t, 25000)));

// Daylight path, step 1: sun elevation (deg) to CCT (K). Illustrative table, interpolated in mired (1e6 / K); clamped outside.
const ELEVATION_TO_CCT = [[0, 2000], [6, 3000], [12, 4000], [25, 5200], [40, 5800], [75, 6500]];
export function elevationToCct(elevation) {
  const t = ELEVATION_TO_CCT;
  if (elevation <= t[0][0]) return t[0][1];
  if (elevation >= t[t.length - 1][0]) return t[t.length - 1][1];
  const i = t.findIndex(([e]) => e > elevation);
  const [e0, k0] = t[i - 1];
  const [e1, k1] = t[i];
  return 1e6 / (1e6 / k0 + ((elevation - e0) / (e1 - e0)) * (1e6 / k1 - 1e6 / k0));
}

export const whitePoint = (spd) => xyzReference(ONES, spd);

export function xyChromaticity([x, y, z]) {
  const s = x + y + z;
  return [x / s, y / s];
}

/** McCamy (1992) approximation of the correlated colour temperature from CIE 1931 xy. */
export function cctMcCamy([x, y]) {
  const n = (x - 0.332) / (y - 0.1858);
  return -449 * n ** 3 + 3525 * n ** 2 - 6823.3 * n + 5520.33;
}

const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
const BRADFORD_INV = [[0.9869929, -0.1470543, 0.1599627], [0.4323053, 0.5183603, 0.0492912], [-0.0085287, 0.0400428, 0.9684867]];
const apply = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

export { BRADFORD, BRADFORD_INV };

/** Adapted mode: Bradford chromatic adaptation that maps the source white onto the D65 white. */
export function adaptToD65(xyz, sourceWhite, d65White = whitePoint(SOURCES.D65)) {
  const [rs, gs, bs] = apply(BRADFORD, sourceWhite);
  const [rd, gd, bd] = apply(BRADFORD, d65White);
  const [r, g, b] = apply(BRADFORD, xyz);
  return apply(BRADFORD_INV, [(r * rd) / rs, (g * gd) / gs, (b * bd) / bs]);
}

export function xyzToLab(xyz, white) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = xyz.map((v, i) => f(v / white[i]));
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIEDE2000 colour difference (Sharma, Wu, Dalal 2005), kL = kC = kH = 1. */
export function deltaE2000([l1, a1, b1], [l2, a2, b2]) {
  const rad = Math.PI / 180;
  const hue = (b, a) => { const h = Math.atan2(b, a) / rad; return h < 0 ? h + 360 : h; };
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1 = Math.hypot(a1p, b1);
  const c2 = Math.hypot(a2p, b2);
  const h1 = c1 === 0 ? 0 : hue(b1, a1p);
  const h2 = c2 === 0 ? 0 : hue(b2, a2p);
  const dL = l2 - l1;
  const dC = c2 - c1;
  let dh = 0;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh * rad) / 2);
  const lBar = (l1 + l2) / 2;
  const cBarP = (c1 + c2) / 2;
  let hBar = h1 + h2;
  if (c1 * c2 !== 0) {
    if (Math.abs(h1 - h2) <= 180) hBar /= 2;
    else hBar = (hBar + (hBar < 360 ? 360 : -360)) / 2;
  }
  const t = 1 - 0.17 * Math.cos((hBar - 30) * rad) + 0.24 * Math.cos(2 * hBar * rad)
    + 0.32 * Math.cos((3 * hBar + 6) * rad) - 0.2 * Math.cos((4 * hBar - 63) * rad);
  const sL = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sC = 1 + 0.045 * cBarP;
  const sH = 1 + 0.015 * cBarP * t;
  const rT = -2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hBar - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}
