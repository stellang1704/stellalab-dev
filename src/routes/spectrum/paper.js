// The Spectrum PDF report: a fixed protocol (Adapted, 5 nm reference), so it does not depend on the HUD controls.
// Every number and figure is computed here from the same functions as the page. No DOM, so Node tests can drive it.
import { COLORCHECKER_NAMES } from '../../math/colorCheckerData.js';
import { SOURCES } from '../../math/colorimetry.js';
import { GRID } from '../../math/spectral.js';
import {
  comparePatches, metamerPair, verifyBandConvergence, verifyBaseline, verifyChromaticity, verifyRoundTrip, v1aRow,
} from './model.js';
import {
  W, equation, f, figure, line, mi, mo, par, sub, svg, table, text,
} from '../../core/paperKit.js';

const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]);

/** Relative spectral power of four contrasting sources, each scaled to its own peak. */
function spdChart() {
  const series = [['D65', '#555', ''], ['A', '#d9822b', '7 3'], ['F2', '#6346e8', ''], ['LED-RGB1', '#1a9c6b', '2 2']];
  const x = (i) => 40 + (i / (GRID.count - 1)) * 590;
  const y = (v) => 190 - v * 165;
  const axis = [380, 480, 580, 680, 780].map((nm) => text(x((nm - 380) / GRID.step), 206, nm, 'middle')).join('');
  const curves = series.map(([name, colour, dash], k) => {
    const peak = Math.max(...SOURCES[name]);
    const points = SOURCES[name].map((v, i) => `${f(x(i), 1)},${f(y(v / peak), 1)}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${colour}" stroke-width="1.6" stroke-dasharray="${dash}"/><line x1="${60 + k * 120}" y1="10" x2="${84 + k * 120}" y2="10" stroke="${colour}" stroke-width="2" stroke-dasharray="${dash}"/>${text(90 + k * 120, 14, name)}`;
  }).join('');
  return svg(225, 'Spectral power distributions', `${line(40, 190, 630, 190, '#666')}${line(40, 25, 40, 190, '#666')}${line(40, 25, 630, 25)}${text(34, 29, '1', 'end')}${text(34, 194, '0', 'end')}${axis}${curves}${text(335, 222, 'Wavelength (nm)', 'middle')}`);
}

/** Worst band error against the 5 nm grid, log scale. */
function convergenceChart(rows) {
  const top = Math.log10(30);
  const bottom = Math.log10(0.1);
  const y = (v) => 20 + ((top - Math.log10(Math.max(v, 0.1))) / (top - bottom)) * 150;
  const grid = [0.1, 1, 10].map((v) => `${line(50, y(v), 630, y(v), v === 1 ? '#c0392b' : undefined)}${text(44, y(v) + 4, v, 'end')}`).join('');
  const bars = rows.map((r, i) => {
    const x = 90 + i * 112;
    return `<rect x="${x}" y="${y(r.max)}" width="54" height="${170 - y(r.max)}" fill="#6346e8"/>${text(x + 27, y(r.max) - 5, f(r.max), 'middle')}${text(x + 27, 186, `N = ${r.bands}`, 'middle')}`;
  }).join('');
  return svg(195, 'Band convergence', `${grid}${bars}${text(10, 12, 'max ΔE00')}${line(50, 170, 630, 170, '#666')}`);
}

/** Per-patch error for two sources, side by side. */
function patchChart(a, b) {
  const max = Math.ceil(Math.max(a.max, b.max) / 5) * 5;
  const y = (v) => 170 - (v / max) * 145;
  const grid = Array.from({ length: max / 5 + 1 }, (_, i) => `${line(40, y(i * 5), 630, y(i * 5))}${text(34, y(i * 5) + 4, i * 5, 'end')}`).join('');
  const bars = a.patches.map((p, i) => {
    const x = 45 + i * 24.3;
    return `<rect x="${f(x, 1)}" y="${y(p.de)}" width="9" height="${170 - y(p.de)}" fill="#d9822b"/><rect x="${f(x + 9, 1)}" y="${y(b.patches[i].de)}" width="9" height="${170 - y(b.patches[i].de)}" fill="#6346e8"/><text transform="translate(${f(x + 12, 1)} 176) rotate(-55)" text-anchor="end" font-size="9">${p.name.replace(/ \(.*/, '')}</text>`;
  }).join('');
  return svg(245, 'Colour error per patch', `${grid}${bars}<rect x="440" y="4" width="10" height="10" fill="#d9822b"/>${text(456, 13, 'CIE A')}<rect x="520" y="4" width="10" height="10" fill="#6346e8"/>${text(536, 13, 'CIE F2')}${text(10, 12, 'ΔE00')}`);
}

const of = (name, arg = 'λ') => `${name}${par('(')}${mi(arg)}${par(')')}`;
const EQ_XYZ = equation(1, `${mi('X')}${mo('=')}${mi('k')}<munder>${mo('∑')}${mi('λ')}</munder>${of(mi('S'))}${of(mi('R'))}${of('<mover><mi>x</mi><mo>¯</mo></mover>')}${mo(',')}<mspace width="1em"/>${mi('k')}${mo('=')}<mfrac><mn>1</mn><mrow><munder>${mo('∑')}${mi('λ')}</munder>${of(mi('S'))}${of('<mover><mi>y</mi><mo>¯</mo></mover>')}</mrow></mfrac>`);
const EQ_RGB = equation(2, `${sub('c', 'RGB')}${mo('=')}${sub('ρ', 'D65')}${mo('⊙')}${sub('ℓ', 'S')}`);
const EQ_CAT = equation(3, `<msup>${mi('v')}<mo>′</mo></msup>${mo('=')}<msup>${mi('M')}<mrow>${mo('−')}<mn>1</mn></mrow></msup>${mi('diag')}${mo('(')}<mfrac><mrow>${mi('M')}${sub('w', 'D65')}</mrow><mrow>${mi('M')}${sub('w', 'S')}</mrow></mfrac>${mo(')')}${mi('M')}${mi('v')}`);


/**
 * Report data for reportHtml(). `lut` is the Jakob-Hanika table (null when it failed to load), `v1a` the generated
 * cross-check, `references` the page's reference list; citation numbers below follow its order.
 */
export function spectrumPaper({ lut, v1a, references, commit = 'unknown' }) {
  const v3 = verifyBandConvergence();
  const rows = verifyBaseline();
  const by = Object.fromEntries(rows.map((r) => [r.source, r]));
  const others = rows.filter((r) => r.source !== 'D65');
  const high = others.reduce((a, r) => (r.mean > a.mean ? r : a));
  const worstMax = others.reduce((a, r) => (r.max > a.max ? r : a));
  const counts = COLORCHECKER_NAMES.map((name) => [name, others.filter((r) => r.worst.includes(name)).length]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const a = comparePatches({ source: 'A', bands: null });
  const f2 = comparePatches({ source: 'F2', bands: null });
  const v0 = lut ? verifyRoundTrip(lut) : null;
  const pairs = lut ? Object.fromEntries(rows.map((r) => [r.source, metamerPair({ source: r.source, bands: null, table: lut }).current.de])) : null;
  const cross = v1aRow(v1a);

  const abstract = `Real-time renderers usually store a surface and a light as three numbers each. This report measures the colour error of that shortcut against a spectral reference on the 24 ColorChecker patches. Over seven tabulated illuminants at 380&ndash;780&nbsp;nm, the RGB baseline matches under D65 by construction, but its mean error rises to <b>${f(high.mean)} &Delta;E00</b> under ${high.source}, with a single-patch maximum of <b>${f(worstMax.max)} &Delta;E00</b> under ${worstMax.source}. A spectral path with ${v3.smallest} equal bands stays below 1 &Delta;E00 of the 5&nbsp;nm reference for every tested source.`;

  const sections = [
    { heading: 'Introduction', html: `<p>The colour of a surface results from the product, wavelength by wavelength, of the light&rsquo;s power distribution and the surface&rsquo;s reflectance, weighted by the observer [1]. Multiplying two RGB triplets discards that structure. The loss matters when a source has narrow peaks, and it can separate two materials that match under daylight (metamerism).</p><p>This report asks two questions: how large is the error of the three-number shortcut across common illuminants, and how few spectral bands are enough to remove it?</p>` },
    { heading: 'Method', html: `<h3>Spectral reference</h3><p>Tristimulus values use the CIE 1931 2&deg; observer on a 5&nbsp;nm grid (${GRID.count} samples) [1], normalised so that a perfect white diffuser has <i>Y</i> = 1. <i>Y</i> and <i>Z</i> follow Eq.&nbsp;1 with their own matching functions.</p>${EQ_XYZ}
<p>The <i>N</i>-band path splits the range into equal bands, sums the source-observer product inside each and multiplies it by the band&rsquo;s mean reflectance.</p>
<h3>RGB baseline (negative control)</h3><p>The albedo &rho; is the linear sRGB colour of the surface under D65, and &#8467; is the linear sRGB colour of the source white. They are multiplied component by component, without clipping.</p>${EQ_RGB}
<h3>Comparison</h3><p>Both results are adapted from the source white <i>w<sub>S</sub></i> to D65 with the linear Bradford matrix <i>M</i>, then compared in CIELAB with CIEDE2000 [2].</p>${EQ_CAT}
<h3>Upsampled materials</h3><p>A material known only by its sRGB colour gets a smooth reflectance from the Jakob&ndash;Hanika sigmoid polynomial [3], with coefficients read from a precomputed 32&sup3; lookup table.</p>` },
    { heading: 'Verification', html: table(1, ['Check', 'Result', 'What it covers'], [
      ['V0 sRGB round trip', v0 ? `mean ${f(v0.mean, 3)}, max ${f(v0.max, 3)} &Delta;E00` : 'not available', 'Upsampling on a 7&times;7&times;7 sRGB grid (internal)'],
      ['V1a ColorChecker', cross.text, 'Agreement with colour-science [5] (independent)'],
      ['V2 chromaticity', `max |&Delta;xy| ${f(verifyChromaticity(), 5)}`, 'A, D50, D65, F2, F11 against CIE values'],
      ['V3 band convergence', `below 1 &Delta;E00 from N = ${v3.smallest}`, 'Band path against the 5 nm grid (internal)'],
    ], 'Checks on the pipeline that produces the results. Patch spectra follow [4].') },
    { heading: 'Results', html: `${figure(2, spdChart(), 'Relative spectral power of four of the sources, each scaled to its own peak. D65 and A have no narrow peaks; F2 and LED-RGB1 do.')}
${table(2, ['Source', 'Mean &Delta;E00', 'Max &Delta;E00', 'Three worst patches', ...(pairs ? ['Metamer pair'] : [])], rows.map((r) => [r.source, f(r.mean), f(r.max), r.source === 'D65' ? '&ndash;' : r.worst.join(', '), ...(pairs ? [f(pairs[r.source])] : [])]), `RGB baseline against the 5 nm reference, 24 patches, adapted to D65.${pairs ? ' The last column is the difference between measured blue (A) and its upsampled twin (B), both spectral.' : ''}`)}
${figure(3, convergenceChart(v3.table), 'Largest error of the N-band path over all patches, all tabulated sources and both ends of the daylight control. The red line marks 1 &Delta;E00.')}` },
    { heading: 'Discussion', html: `<p><b>D65 agreement is expected by construction.</b> The albedo is defined under D65 and the D65 light colour is white, so Eq.&nbsp;2 returns the reference by construction. It holds only without clipping: a clamped albedo leaves cyan about 2.4 &Delta;E00 off.</p>
<p><b>Smooth sources can also give large errors.</b> CIE A is as smooth as a source gets, yet its mean error is ${f(by.A.mean)} &Delta;E00, against ${f(by.D50.mean)} for D50 and ${f(by.F2.mean)} for F2. The distance of the source white from D65 therefore matters as well as spikes. This experiment does not separate the two effects.</p>
<p><b>Saturated patches have large errors.</b> The patches that appear most often among the three worst are ${list(counts.map(([name, n]) => `${name} (${n} of ${others.length} non-D65 sources)`))}.</p>
<p><b>Cost.</b> N = ${v3.smallest} is the smallest tested band count that meets the 1 &Delta;E00 criterion on the worst case. The next smaller one does not (Figure&nbsp;3).</p>` },
    { heading: 'Limitations', html: `<ul><li>Relative colorimetry only: no fluorescence, polarisation or absolute radiometry.</li><li>24 patches and seven illuminants are a test set, not a survey of real materials.</li><li>One RGB baseline is tested (unclipped, linear sRGB primaries). Wider-gamut working spaces could score differently.</li><li>&Delta;E00 is taken before tone mapping and display clipping. The page&rsquo;s 3D view shades one spectral colour per material, not per pixel.</li><li>Only V1a is checked against an independent implementation.</li></ul>` },
    { heading: 'Open questions and next steps', html: '<ul><li>How much of the error comes from narrow spectral peaks, and how much from the distance between the source white and D65?</li><li>Would a wide-gamut RGB working space reduce the error of the baseline?</li><li>How do the results change with measured spectra of real materials, including fluorescent ones?</li></ul>' },
    { heading: 'Reproducibility', html: `<p>Source: <code>github.com/stellang1704/stellalab-dev</code>, commit <code>${commit}</code>. The computations are in <code>src/math</code> and <code>src/routes/spectrum</code>; <code>npm test</code> asserts them and <code>tools/spectrum</code> regenerates the reference data. All results use Adapted mode and the 5&nbsp;nm grid, whatever the page controls show.</p>` },
  ];

  const highlight = figure(1, patchChart(a, f2), 'Main result: colour error of the RGB baseline on each ColorChecker patch under CIE A and F2.');

  return { abstract, highlight, sections, references: references.filter((r) => !r.startsWith('McCamy')) };
}
