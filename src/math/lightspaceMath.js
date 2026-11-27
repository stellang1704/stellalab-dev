/**
 * Project 01 — Hybrid Architectural Lighting
 * Pure math for the controlled PointLight illuminance behaviour test.
 * No Three.js imports: this module is verified in Node by the verify-3d-math skill.
 *
 * Model (relative, uncalibrated):  E_rel ∝ I · cos θ / d²
 * Three.js MeshLambertMaterial with PointLight(decay = 2, distance = 0) outputs
 *   L_out = albedo / π · I · cos θ / d²    (linear, before tone mapping)
 * so normalized trends must match this model exactly up to float precision.
 */

export const DEG2RAD = Math.PI / 180;

/** Relative irradiance at a receiver point. thetaRad = incidence angle from surface normal. */
export function relativeIrradiance(intensity, distance, thetaRad) {
  if (distance <= 0) throw new RangeError('distance must be > 0');
  return (intensity * Math.max(Math.cos(thetaRad), 0)) / (distance * distance);
}

/** Expected linear radiance of a white Lambertian receiver as rendered by Three.js. */
export function lambertRadiance(intensity, distance, thetaRad, albedo = 1) {
  return (albedo / Math.PI) * relativeIrradiance(intensity, distance, thetaRad);
}

/** Normalize an array against a FIXED reference value (never per-frame peak for the heatmap). */
export function normalizeTo(values, reference) {
  if (!(reference > 0)) throw new RangeError('reference must be > 0');
  return values.map((v) => v / reference);
}

/** Normalize against the peak of the sweep (used only for trend-curve comparison). */
export function normalizeToPeak(values) {
  return normalizeTo(values, Math.max(...values));
}

/** Theoretical distance sweep at θ = 0°. */
export function distanceSweep(intensity, distances) {
  return distances.map((d) => lambertRadiance(intensity, d, 0));
}

/** Theoretical incidence-angle sweep at fixed distance. */
export function angleSweep(intensity, distance, anglesDeg) {
  return anglesDeg.map((a) => lambertRadiance(intensity, distance, a * DEG2RAD));
}

/**
 * Compare measured vs. theoretical curves after peak normalization.
 * Returns max absolute error and RMSE of the normalized curves.
 */
export function compareTrend(measured, theoretical) {
  if (measured.length !== theoretical.length) throw new Error('length mismatch');
  const m = normalizeToPeak(measured);
  const t = normalizeToPeak(theoretical);
  let maxAbs = 0;
  let sq = 0;
  for (let i = 0; i < m.length; i++) {
    const e = Math.abs(m[i] - t[i]);
    maxAbs = Math.max(maxAbs, e);
    sq += e * e;
  }
  return { maxAbsError: maxAbs, rmse: Math.sqrt(sq / m.length), measuredNorm: m, theoreticalNorm: t };
}

/** Fit exponent k of E ∝ d^k via log-log least squares (expected k = −2). */
export function fitPowerLawExponent(distances, values) {
  const xs = distances.map(Math.log);
  const ys = values.map(Math.log);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return num / den;
}

/** False-colour ramp used by the relative illuminance heatmap (blue → green → yellow → red). t in [0,1]. */
export function heatmapColor(t) {
  const x = Math.min(Math.max(t, 0), 1);
  if (x < 1 / 3) {
    const k = x * 3;
    return [0, k, 1 - k];
  }
  if (x < 2 / 3) {
    const k = (x - 1 / 3) * 3;
    return [k, 1, 0];
  }
  const k = (x - 2 / 3) * 3;
  return [1, 1 - k, 0];
}

/** Canonical bake definitions (must match the Blender Cycles bakes). */
export const LIGHTING_SCENARIOS = Object.freeze({
  midday: { id: 'midday', label: 'High Noon', sunElevationDeg: 75, sunAzimuthDeg: 165, sun: true, coveLed: 0 },
  daylight: { id: 'daylight', label: 'Natural Daylight', sunElevationDeg: 40, sunAzimuthDeg: 135, sun: true, coveLed: 0 },
  golden: { id: 'golden', label: 'Golden Hour', sunElevationDeg: 12, sunAzimuthDeg: 250, sun: true, coveLed: 0.35 },
  night: { id: 'night', label: 'Night Gathering', sunElevationDeg: -8, sunAzimuthDeg: 260, sun: false, coveLed: 1 },
});
