import { caseStudy } from '../../core/hudShell.js';
import { BAND_COUNTS, SOURCE_NAMES } from './model.js';

// What each light source is. CCTs: CIE 15:2018 for the LEDs, ISO/CIE 11664-2 for D50 and D65, CIE A is defined at 2856 K; F2 is about 4230 K (some sources say 4100 K)
const SOURCE_TIPS = {
  Daylight: 'CIE daylight at the color temperature set below. Smooth spectrum',
  A: 'CIE A: tungsten filament, 2856 K. Smooth spectrum',
  D50: 'CIE D50: daylight, 5003 K. Smooth spectrum',
  D65: 'CIE D65: average daylight, 6504 K. RGB and spectral agree under D65 only because the RGB baseline is not clipped. With a clamped albedo, cyan differs by about 2.4 ΔE00 under D65.',
  F2: 'CIE F2: cool white fluorescent, about 4230 K. Spiky spectrum',
  F11: 'CIE F11: narrow tri-band fluorescent, 4000 K. Three sharp peaks',
  'LED-B3': 'CIE LED-B3: phosphor-converted blue LED, 4103 K',
  'LED-RGB1': 'CIE LED-RGB1: red, green and blue LEDs mixed, 2840 K. Three separate peaks',
};

/** Printed at the end of the PDF report. */
export const REFERENCES = [
  'CIE 15:2004. <i>Colorimetry</i>, 3rd ed. Commission Internationale de l&rsquo;&Eacute;clairage.',
  'Sharma, G., Wu, W., Dalal, E. N. (2005). The CIEDE2000 color-difference formula: implementation notes, supplementary test data, and mathematical observations. <i>Color Research &amp; Application</i> 30(1), 21&ndash;30.',
  'Jakob, W., Hanika, J. (2019). A low-dimensional function space for efficient spectral upsampling. <i>Computer Graphics Forum</i> 38(2).',
  'Ohta, N. (1997). <i>The Basis of Color Reproduction Engineering</i>. Corona-sha (ColorChecker spectra).',
  'McCamy, C. S. (1992). Correlated color temperature as an explicit function of chromaticity coordinates. <i>Color Research &amp; Application</i> 17(2), 142&ndash;144.',
  'Colour Developers. <i>colour-science</i> 0.4.7 (Python), independent cross-check for V1a, https://www.colour-science.org.',
];

/** Page markup for Pillar 01: the comparison stage plus the case-study HUD. */
export function spectrumMarkup({ defaults }) {
  const on = (cond) => (cond ? ' class="on"' : '');
  const hud = caseStudy({
    kicker: 'Pillar 01 // Spectrum',
    references: REFERENCES,
    name: 'Spectrum',
    title: 'RGB vs Spectral Colour Evaluation',
    subtitle: 'Per-material RGB versus spectral color evaluation under tabulated light sources &mdash; the 24 measured ColorChecker materials, band-integrated CIE colorimetry, CIEDE2000 color error, and an in-page verification panel (V0&ndash;V4), with one independent colour-science cross-check (V1a) and internal band-convergence, baseline and round-trip checks.',
    controls: `
      <p class="hud-controls-hint mono"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2"/></svg><span><span class="hint-fine">Drag orbit&nbsp;· <span class="hs">Right-drag</span> pan&nbsp;· Scroll zoom&nbsp;· Drag or arrow-key the white bar&nbsp;· <span class="hs">[&nbsp;]</span> step light sources</span><span class="hint-coarse">1-finger orbit&nbsp;· 2-finger pan &amp; zoom&nbsp;· Drag the white bar to compare</span></span></p>
      <p class="hud-controls-hint mono" id="sp-diff" aria-live="polite"></p>
      <div class="hud-cta-row"><span class="hud-cta-label">View</span>
        <div class="row" id="sp-view"><button data-v="3d" class="on" aria-pressed="true" data-tip="The living room with the two armchairs">Still life</button><button data-v="patches" aria-pressed="false" data-tip="The 24 ColorChecker patches as a grid">24 patches</button></div></div>
      <div class="hud-cta-row" id="sp-cmp-row"><span class="hud-cta-label">Split compares</span>
        <div class="row" id="sp-cmp"><button data-c="split" class="on" aria-pressed="true" data-tip="Left: RGB baseline. Right: spectral path. Same light source">RGB | Spectral</button><button data-c="light" aria-pressed="false" data-tip="Both sides spectral: D65 on the left, the chosen light source on the right">D65 | Source</button></div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Light source</span>
        <div class="hud-cta-grid-4 sp-grid" id="sp-src">${SOURCE_NAMES.map((s) => `<button data-s="${s}"${on(s === defaults.source)} aria-pressed="${s === defaults.source}" data-tip="${SOURCE_TIPS[s] ?? ''}">${s}</button>`).join('')}</div></div>
      <div class="hud-cta-row" id="sp-sun"><span class="hud-cta-label">Daylight color temperature</span>
        <label>CIE D-series<input type="range" id="sp-cct" min="4000" max="7600" value="${defaults.cct}" step="1"/><output id="sp-cct-o"></output></label></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Compare</span>
        <div class="row" id="sp-mode"><button data-adapted="1"${defaults.adapted ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'} data-tip="Map the light source's white to D65, like the eye or a camera's white balance">Adapted</button><button data-adapted="0"${defaults.adapted ? ' aria-pressed="false"' : ' class="on" aria-pressed="true"'} data-tip="No white mapping: shows the raw color cast of the light source">Unadapted</button></div></div>
      <p class="hud-controls-hint mono">Unadapted shows the color cast of the light. Adapted removes it, like white balance, so only the finer differences remain.</p>
      <div class="hud-cta-row"><span class="hud-cta-label">Integration</span>
        <div class="row" id="sp-integ"><button data-i="bands" class="on" aria-pressed="true" data-tip="Spectral path on N equal wavelength bands">Band-integrated</button><button data-i="ref" aria-pressed="false" data-tip="The 5 nm reference grid, 81 samples">5 nm reference</button></div></div>
      <div class="hud-cta-row" id="sp-bands-row"><span class="hud-cta-label">Render bands N</span>
        <div class="hud-cta-grid-5" id="sp-bands">${BAND_COUNTS.map((n) => `<button data-n="${n}"${on(n === defaults.bands)} aria-pressed="${n === defaults.bands}">${n}</button>`).join('')}</div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Overlays</span>
        <div class="row"><button id="sp-heat" aria-pressed="false" data-tip="Still life view: paint the spectral side with the color error of each material">&Delta;E00 heatmap</button><button id="sp-values" class="on" aria-pressed="true" data-tip="24 patches view: print the color error (ΔE00, RGB baseline vs spectral) on each patch">Patch &Delta;E00</button></div></div>
      <div class="hud-section-divider">// LIVE LIGHT SOURCE &amp; COLOR ERROR</div>
      <canvas id="sp-spd" class="sp-spd" width="420" height="96" role="img" aria-label="Spectral power distribution of the selected light source"></canvas>
      <table class="metrics" id="sp-live"></table>
      <div class="hud-section-divider">// VERIFICATION V0&ndash;V4</div>
      <table class="metrics metrics-fit" id="sp-verify"></table>`,
    stages: {
      Problem: `<p>A renderer that multiplies three numbers per surface cannot represent how a spiky light source changes a color, so two materials that look identical under one light can look different under another.</p>
        <p class="sp-explain"><b>Explain in 1 minute &middot; metamerism.</b> Two cloths can have nearly equal CIE XYZ under D65 (CIE 1931 2&deg; observer) yet different reflectance spectra. Under a light source with only three narrow bands, that hidden difference appears.</p>`,
      Objective: '<p>Measure how far an RGB baseline is from a spectral color pipeline (per material) across eight light sources and the 24 measured ColorChecker materials, with one independent colour-science cross-check (V1a), and illustrate a designed near-metamer pair: two materials that match under D65 separate under a spiky source.</p>',
      'Technical Approach': `<ul><li>CIE 1931 2&deg; observer on 380&ndash;780 nm; every color is relative (a perfect white diffuser has Y&nbsp;=&nbsp;1) and compared with CIEDE2000.</li>
        <li>Spectral path: light source and observer curves are summed over N equal bands; the 5&nbsp;nm grid is the reference. Adapted mode maps the source white to D65 with a linear Bradford matrix.</li>
        <li>RGB baseline: the D65 sRGB color of the material times the sRGB color of the light. It is the negative control.</li>
        <li>Upsampled materials use the Jakob&ndash;Hanika sigmoid-polynomial reflectance model through a 32&sup3; lookup table.</li></ul>
        <p class="sp-explain"><b>Explain in 1 minute &middot; bands.</b> Splitting the spectrum into few wide bands is cheap but misses narrow spikes (fluorescent, LED). More bands cost more and converge on the 5&nbsp;nm answer.</p>`,
      Implementation: '<p class="muted">Pure-JS colorimetry in <code>src/math</code>, checked against a Python <code>colour-science</code> reference. The still life is a Blender living room exported as one Draco <code>.glb</code> with baked ambient occlusion; each material&rsquo;s sRGB base color is upsampled to a reflectance and re-integrated under the chosen light. The 3D view and the 24-patch grid use the same numbers. The lights in the scene stay plain white and only shape the form, so a light source changes the result through the spectra, never through a tinted bulb. Plain, low-saturation surfaces stay close to the RGB baseline; saturated ones (the metamer cloths, wood, brass) drift, and the live line above the controls says which one drifts most.</p>',
      Evaluation: '<p>V0, V2 and V3 are recomputed in your browser when the page opens. V1a (ColorChecker against colour-science) is generated from the same computation the node tests assert; V4 (RGB baseline against the 5 nm spectral reference, per light source) is computed live.</p>',
      Limitations: `<ul><li>Relative colorimetry only: no fluorescence, polarization or absolute radiometry.</li>
        <li>Daylight is the CIE D-series at the color temperature you pick (4000&ndash;7600&nbsp;K); D50 (5003&nbsp;K) and D65 (6504&nbsp;K) are also listed as tabulated sources.</li>
        <li>The spectral step is per material, not per pixel: each surface gets one spectrally computed color, and the browser shades it as usual. Textures keep their own RGB detail. Neutral surfaces (gray, white) are nearly identical: ΔE00 ≤ about 0.02 for flat neutral colours, and ≤ 0.8 for measured neutral patches under spiky sources.</li>
        <li>The cyan patch lies outside sRGB under D65, so its displayed color is clipped.</li></ul>`,
    },
  });
  return `
    <div class="sp-stage" aria-label="RGB baseline and spectral path compared on the 24 ColorChecker patches">
      <canvas class="sp-canvas" id="sp-canvas"></canvas>
      <span class="sp-tag sp-tag-left" id="sp-tag-l">RGB BASELINE</span><span class="sp-tag sp-tag-right" id="sp-tag-r">SPECTRAL PATH</span>
      <span class="sp-cloth" id="sp-cloth-a">A &middot; Measured</span><span class="sp-cloth" id="sp-cloth-b">B &middot; Upsampled</span>
      <div class="sp-patch-tip" id="sp-patch-tip" role="status" aria-live="polite" hidden></div>
      <div class="sp-legend" id="sp-legend" hidden><span>0</span><i></i><span>10+ &Delta;E00</span></div>
      <div class="sp-bar" id="sp-bar" role="slider" aria-label="Split between RGB baseline and spectral path" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" tabindex="0"></div>
    </div>
    ${hud}`;
}
