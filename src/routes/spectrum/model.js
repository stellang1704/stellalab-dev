// Pure model of the Spectrum page: ColorChecker patches under a light source, rendered by the RGB baseline and by the spectral path,
// plus the live verification numbers. No DOM here, so Node tests can drive it.
import { COLORCHECKER, COLORCHECKER_NAMES } from '../../math/colorCheckerData.js';
import {
  D65, GRID, xyzBands, xyzReference, xyzToLinearSrgb, linearSrgbToXyz,
} from '../../math/spectral.js';
import {
  SOURCES, adaptToD65, cctMcCamy, daylightSpd, deltaE2000, whitePoint, xyChromaticity, xyzToLab,
} from '../../math/colorimetry.js';
import { rgbToReflectance } from '../../math/jakob.js';

export const SOURCE_NAMES = ['Daylight', 'A', 'D50', 'D65', 'F2', 'F11', 'LED-B3', 'LED-RGB1'];
export const BAND_COUNTS = [4, 8, 16, 20, 40];
const D65_WHITE = whitePoint(D65);
const BLUE = COLORCHECKER_NAMES.indexOf('blue');

/** Daylight is the CIE D-series at a chosen correlated colour temperature (4000-25000 K); the other names are tabulated illuminants. */
export const sourceSpd = (name, cct = 6504) => (name === 'Daylight' ? daylightSpd(cct) : SOURCES[name]);

const encode = (v) => { const c = Math.min(Math.max(v, 0), 1); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
/** Display colour [r, g, b] in 0-255 for a relative XYZ (white diffuser Y = 1) shown on a D65 sRGB display. */
export const xyzToDisplay = (xyz) => xyzToLinearSrgb(xyz).map(encode);

/** Spectral path XYZ: N-band render grid, or the 5 nm reference grid when bands is null. */
const spectralXyz = (refl, spd, bands) => (bands ? xyzBands(refl, spd, bands) : xyzReference(refl, spd));

/**
 * RGB baseline XYZ: the D65 sRGB colour of the material times the sRGB colour of the light source's white (a x L).
 * RGB and spectral agree under D65 only because this baseline is not clipped; with a clamped albedo,
 * cyan differs by about 2.4 ΔE00 under D65.
 */
function baselineXyz(refl, white) {
  const albedo = xyzToLinearSrgb(xyzReference(refl, D65));
  const light = xyzToLinearSrgb(white);
  return linearSrgbToXyz(albedo.map((a, i) => a * light[i]));
}

/** One patch under a light source: both pipelines as XYZ (adapted to D65 when adapted) and their colour error. */
function renderPatch(refl, spd, white, { adapted, bands }) {
  const spectral = spectralXyz(refl, spd, bands);
  const baseline = baselineXyz(refl, white);
  const s = adapted ? adaptToD65(spectral, white) : spectral;
  const b = adapted ? adaptToD65(baseline, white) : baseline;
  return { spectral: s, baseline: b, de: deltaE2000(xyzToLab(s, D65_WHITE), xyzToLab(b, D65_WHITE)) };
}

const stats = (values) => ({ mean: values.reduce((a, v) => a + v, 0) / values.length, max: Math.max(...values) });

/** The 24 ColorChecker patches for the current controls. bands = null means the 5 nm reference grid. */
export function comparePatches({ source, cct = 6504, bands = 16, adapted = true }) {
  const spd = sourceSpd(source, cct);
  const white = whitePoint(spd);
  const patches = COLORCHECKER.map((refl, i) => {
    const p = renderPatch(refl, spd, white, { adapted, bands });
    return { name: COLORCHECKER_NAMES[i], spectral: xyzToDisplay(p.spectral), baseline: xyzToDisplay(p.baseline), de: p.de };
  });
  const { mean, max } = stats(patches.map((p) => p.de));
  const worst = patches.reduce((w, p) => (p.de > w.de ? p : w));
  const xy = xyChromaticity(white);
  return { patches, mean, max, worst, xy, cct: cctMcCamy(xy), spd };
}

/** Colour error of the N-band render grid against the 5 nm reference grid over all patches (Adapted). */
export function bandError({ source, cct = 6504, bands }) {
  const spd = sourceSpd(source, cct);
  const white = whitePoint(spd);
  const de = COLORCHECKER.map((refl) => {
    const a = adaptToD65(xyzBands(refl, spd, bands), white);
    const b = adaptToD65(xyzReference(refl, spd), white);
    return deltaE2000(xyzToLab(a, D65_WHITE), xyzToLab(b, D65_WHITE));
  });
  return stats(de);
}

/** The metamer pair: the measured ColorChecker blue and an upsampled cloth with the same D65 colour. Null until the LUT is loaded. */
export function metamerPair({ source, cct = 6504, bands = 16, adapted = true, table }) {
  if (!table) return null;
  const measured = COLORCHECKER[BLUE];
  const albedo = xyzToLinearSrgb(xyzReference(measured, D65)).map((v) => Math.min(Math.max(v, 0), 1));
  const upsampled = rgbToReflectance(albedo, table);
  const at = (name) => {
    const spd = sourceSpd(name, cct);
    const white = whitePoint(spd);
    const m = spectralXyz(measured, spd, bands);
    const u = spectralXyz(upsampled, spd, bands);
    const [mm, uu] = adapted ? [adaptToD65(m, white), adaptToD65(u, white)] : [m, u];
    return { measured: xyzToDisplay(mm), upsampled: xyzToDisplay(uu), de: deltaE2000(xyzToLab(mm, D65_WHITE), xyzToLab(uu, D65_WHITE)), upsampledSpd: upsampled };
  };
  return { current: at(source), d65: at('D65'), measuredSpd: measured, upsampledSpd: upsampled };
}

// CIE published chromaticities (2 degree observer), V2
const PUBLISHED_XY = { A: [0.44758, 0.40745], D50: [0.34567, 0.3585], D65: [0.31272, 0.32903], F2: [0.37208, 0.37529], F11: [0.38052, 0.37713] };

/** V2: largest |dx|, |dy| between the computed and the published chromaticity of A, D50, D65, F2, F11. */
export function verifyChromaticity() {
  let worst = 0;
  for (const [name, xy] of Object.entries(PUBLISHED_XY)) {
    const got = xyChromaticity(whitePoint(SOURCES[name]));
    worst = Math.max(worst, Math.abs(got[0] - xy[0]), Math.abs(got[1] - xy[1]));
  }
  return worst;
}

const SRGB_TO_XYZ_LUT = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]; // the matrix the LUT was built with

/** V0: sRGB to spectrum to XYZ under D65 against the original colour, over a grid that includes the gamut corners. */
export function verifyRoundTrip(table) {
  const steps = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
  const de = [];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const rgb = [r, g, b];
    const original = SRGB_TO_XYZ_LUT.map((row) => row[0] * r + row[1] * g + row[2] * b);
    const back = xyzReference(rgbToReflectance(rgb, table), D65);
    de.push(deltaE2000(xyzToLab(original, D65_WHITE), xyzToLab(back, D65_WHITE)));
  }
  return stats(de);
}

/** The tabulated sources: Daylight is a continuous model (at 6504 K it is D65 again), so the checks list it by its end points instead. */
const TABULATED = SOURCE_NAMES.filter((name) => name !== 'Daylight');
const DAYLIGHT_ENDS = [4000, 7600]; // both ends of the colour temperature control

/** V3: smallest N whose worst colour error against the 5 nm reference stays below 1 dE00 for every tabulated source and both ends of Daylight. */
export function verifyBandConvergence() {
  const table = BAND_COUNTS.map((bands) => ({
    bands,
    max: Math.max(
      ...TABULATED.map((source) => bandError({ source, bands }).max),
      ...DAYLIGHT_ENDS.map((cct) => bandError({ source: 'Daylight', cct, bands }).max),
    ),
  }));
  return { table, smallest: table.find((row) => row.max < 1)?.bands ?? null };
}

export { GRID };

/** Context tag for every ΔE00 figure, built from state so a label cannot disagree with the numbers. bands = null is the 5 nm reference grid. */
export const deContext = ({ scope, adapted, bands }) => `${scope === 'scene' ? 'scene objects' : '24 patches'} · ${adapted ? 'Adapted' : 'Unadapted'} · ${bands ? `N = ${bands}` : '5 nm'}`;

/** Mirrors the arguments verifyBaseline() passes to comparePatches (adapted defaults to true, bands: null). */
export const BASELINE_NOTE = 'V4 computed on 24 patches, Adapted (Bradford → D65), 5 nm reference.';

/** V1a row text and pass/fail from data/spectrum/v1a.json (generated by tools/spectrum/generate_v1a.mjs). */
export const v1aRow = ({ patches, mean, max }) => ({
  text: `mean ${mean.toExponential(1)} · max ${max.toExponential(1)} ΔE00 (${patches} patches, D65)`,
  pass: mean < 0.05 && max < 0.05,
});

/** The CCT slider only drives Daylight: every other source is disabled and shows its own approximate CCT (McCamy 1992). */
export const cctControl = (source, sliderCct, sourceCct) => (
  source === 'Daylight' ? { enabled: true, text: `${sliderCct} K` } : { enabled: false, text: `${Math.round(sourceCct)} K` });

/** Live-panel label of the metamer row, naming the source it was computed under. */
export const metamerLabel = (source) => `Metamer pair (A vs B), ${source}`;

/** Where ΔE00 is computed: renderPatch() takes Lab of the (adapted) XYZ, before xyzToDisplay clips to sRGB. */
export const DE_DOMAIN = 'ΔE00 in CIELAB from scene-linear XYZ, before tone mapping and display clipping.';

export const D65_NOTE = 'RGB and spectral agree under D65 only because the RGB baseline is not clipped. With a clamped albedo, cyan differs by about 2.4 ΔE00 under D65.';

/** V4: RGB baseline against the 5 nm spectral reference per tabulated source (Adapted): mean, max and the three worst patches. */
export function verifyBaseline() {
  return TABULATED.map((source) => {
    const r = comparePatches({ source, bands: null });
    const worst = [...r.patches].sort((a, b) => b.de - a.de).slice(0, 3).map((p) => p.name);
    return { source, mean: r.mean, max: r.max, worst };
  });
}

const MEASURED_CLOTH = 'Mat_Cloth_Measured';
const UPSAMPLED_CLOTH = 'Mat_Cloth_Upsampled';
const CHART_MATERIAL = 'Mat_ColorChecker';

/** Linear sRGB albedo (0-1) of a measured reflectance under D65, the colour a three-number material would store. */
const albedoOf = (refl) => xyzToLinearSrgb(xyzReference(refl, D65)).map((v) => Math.min(Math.max(v, 0), 1));

/**
 * Display colours for every still-life material under one light source.
 * `albedos` maps a material name to its linear sRGB albedo. The two cloths and the chart use the measured ColorChecker blue
 * and the 24 measured patches; every other material is upsampled from its albedo with the Jakob-Hanika table.
 * Returns { materials: { name: { baseline, spectral, de } }, patches: [{ baseline, spectral, de }] } with colours in 0-255.
 */
export function sceneColours({ source, cct = 6504, bands = null, adapted = true, table, albedos }) {
  if (!table) throw new Error('sceneColours needs the reflectance table');
  const spd = sourceSpd(source, cct);
  const white = whitePoint(spd);
  const pack = (refl) => {
    const p = renderPatch(refl, spd, white, { adapted, bands });
    return { baseline: xyzToDisplay(p.baseline), spectral: xyzToDisplay(p.spectral), de: p.de };
  };
  const materials = {};
  for (const [name, albedo] of Object.entries(albedos)) {
    if (name === CHART_MATERIAL) continue;
    const refl = name === MEASURED_CLOTH ? COLORCHECKER[BLUE]
      : rgbToReflectance(name === UPSAMPLED_CLOTH ? albedoOf(COLORCHECKER[BLUE]) : albedo, table);
    materials[name] = pack(refl);
  }
  return { materials, patches: COLORCHECKER.map(pack) };
}
