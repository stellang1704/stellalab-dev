// V1a: ColorChecker under D65, JS Lab vs the colour-science Lab stored in data/reference.json.
// Writes data/spectrum/v1a.json, which the HUD shows; tests/materials.test.js asserts the same computation.
// Run: node tools/spectrum/generate_v1a.mjs   (after generate_colorchecker.py has refreshed reference.json)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COLORCHECKER } from '../../src/math/colorCheckerData.js';
import { D65, xyzReference } from '../../src/math/spectral.js';
import { whitePoint, xyzToLab, deltaE2000 } from '../../src/math/colorimetry.js';

const OUT = new URL('../../data/spectrum/v1a.json', import.meta.url);

export function computeV1a() {
  const ref = JSON.parse(readFileSync(new URL('../../data/reference.json', import.meta.url)));
  const white = whitePoint(D65);
  const de = ref.colorChecker.patches.map((p, i) => deltaE2000(xyzToLab(xyzReference(COLORCHECKER[i], D65), white), p.lab));
  return { patches: de.length, mean: de.reduce((s, v) => s + v, 0) / de.length, max: Math.max(...de) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, `${JSON.stringify(computeV1a(), null, 1)}\n`);
  console.log('wrote data/spectrum/v1a.json');
}
