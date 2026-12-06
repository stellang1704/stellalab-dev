import { caseStudy } from '../../core/hudShell.js';
import { BAND_COUNTS, SOURCE_NAMES } from './model.js';

const PRESETS = [['Midday', 75], ['Daylight', 40], ['Golden', 12], ['Sunset', 3]];

/** Page markup for Pillar 01: the comparison stage plus the case-study HUD. */
export function spectrumMarkup({ defaults }) {
  const on = (cond) => (cond ? ' class="on"' : '');
  const hud = caseStudy({
    kicker: 'Pillar 01 // Spectral Rendering',
    name: 'Spectrum',
    title: 'RGB vs Spectral Rendering',
    subtitle: 'RGB versus spectral rendering under real light sources &mdash; the 24 measured ColorChecker materials, band-integrated CIE colorimetry, CIEDE2000 colour error, and a verification layer that checks each number against an independent reference.',
    controls: `
      <p class="hud-controls-hint mono"><span class="hint-fine">Drag the white bar to compare · Arrow keys nudge it · [ ] step light sources</span><span class="hint-coarse">Drag the white bar to compare</span></p>
      <div class="hud-cta-row"><span class="hud-cta-label">View</span>
        <div class="row" id="sp-view"><button data-v="3d" class="on" aria-pressed="true" data-tip="The still-life scene; drag to orbit">Still life</button><button data-v="patches" aria-pressed="false" data-tip="The 24 ColorChecker patches as a flat grid">24 patches</button></div></div>
      <div class="hud-cta-row" id="sp-cmp-row"><span class="hud-cta-label">Split compares</span>
        <div class="row" id="sp-cmp"><button data-c="split" class="on" aria-pressed="true" data-tip="Left: RGB baseline. Right: spectral path. Same light source">RGB | Spectral</button><button data-c="light" aria-pressed="false" data-tip="Both sides spectral: D65 on the left, the chosen light source on the right">D65 | Source</button></div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Light source</span>
        <div class="hud-cta-grid-4 sp-grid" id="sp-src">${SOURCE_NAMES.map((s) => `<button data-s="${s}"${on(s === defaults.source)} aria-pressed="${s === defaults.source}">${s}</button>`).join('')}</div></div>
      <div class="hud-cta-row" id="sp-sun"><span class="hud-cta-label">Time of day (Daylight)</span>
        <label>Sun elevation<input type="range" id="sp-elev" min="0" max="75" value="${defaults.elevation}" step="1"/><output id="sp-elev-o"></output></label>
        <div class="hud-cta-grid-4" id="sp-presets">${PRESETS.map(([n, e]) => `<button data-e="${e}">${n}</button>`).join('')}</div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Compare</span>
        <div class="row" id="sp-mode"><button data-adapted="1" class="on" aria-pressed="true" data-tip="Map the light source's white to D65, like the eye or a camera's white balance">Adapted</button><button data-adapted="0" aria-pressed="false" data-tip="No white mapping: shows the raw colour cast of the light source">Unadapted</button></div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Integration</span>
        <div class="row" id="sp-integ"><button data-i="bands" class="on" aria-pressed="true" data-tip="Spectral path on N equal wavelength bands">Band-integrated</button><button data-i="ref" aria-pressed="false" data-tip="The 5 nm reference grid, 81 samples">5 nm reference</button></div></div>
      <div class="hud-cta-row" id="sp-bands-row"><span class="hud-cta-label">Render bands N</span>
        <div class="hud-cta-grid-5" id="sp-bands">${BAND_COUNTS.map((n) => `<button data-n="${n}"${on(n === defaults.bands)} aria-pressed="${n === defaults.bands}">${n}</button>`).join('')}</div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">Overlays</span>
        <div class="row"><button id="sp-heat" aria-pressed="false" data-tip="Paint the spectral side with the colour error of each material (RGB baseline vs spectral)">&Delta;E00 heatmap</button><button id="sp-meta" class="on" aria-pressed="true" data-tip="24 patches view: measured blue and an upsampled cloth with the same D65 colour">Metamer pair</button><button id="sp-values" class="on" aria-pressed="true" data-tip="24 patches view: print the colour error on each patch">Patch &Delta;E00</button></div></div>
      <div class="hud-cta-row"><span class="hud-cta-label">In development</span>
        <div class="row"><button disabled data-tip="Planned for a later version">VR</button></div></div>
      <div class="hud-section-divider">// LIVE LIGHT SOURCE &amp; COLOUR ERROR</div>
      <canvas id="sp-spd" class="sp-spd" width="420" height="96" role="img" aria-label="Spectral power distribution of the selected light source"></canvas>
      <table class="metrics" id="sp-live"></table>
      <div class="hud-section-divider">// VERIFICATION V0&ndash;V4</div>
      <table class="metrics metrics-fit" id="sp-verify"></table>`,
    stages: {
      Problem: `<p>A renderer that multiplies three numbers per surface cannot represent how a spiky light source changes a colour, so two materials that look identical under one light can look different under another.</p>
        <p class="sp-explain"><b>Explain in 1 minute &middot; metamerism.</b> Two cloths can send the same R, G, B to your eye under daylight yet reflect different mixes of wavelengths. Under an LED that emits only three narrow bands, that hidden difference appears.</p>`,
      Objective: '<p>Measure, with independent references, how far an RGB baseline is from spectral rendering across seven light sources and the 24 measured ColorChecker materials, and show the one case where it matters most: a metamer pair.</p>',
      'Technical Approach': `<ul><li>CIE 1931 2&deg; observer on 380&ndash;780 nm; every colour is relative (a perfect white diffuser has Y&nbsp;=&nbsp;1) and compared with CIEDE2000.</li>
        <li>Spectral path: light source and observer curves are summed over N equal bands; the 5&nbsp;nm grid is the reference. Adapted mode maps the source white to D65 with a Bradford transform.</li>
        <li>RGB baseline: the D65 sRGB colour of the material times the sRGB colour of the light. It is the negative control.</li>
        <li>Upsampled materials use the Jakob&ndash;Hanika sigmoid-polynomial reflectance model through a 32&sup3; lookup table.</li></ul>
        <p class="sp-explain"><b>Explain in 1 minute &middot; bands.</b> Splitting the spectrum into few wide bands is cheap but misses narrow spikes (fluorescent, LED). More bands cost more and converge on the 5&nbsp;nm answer.</p>`,
      Implementation: '<p class="muted">Pure-JS colorimetry in <code>src/math</code>, checked against a Python <code>colour-science</code> reference. The still-life scene and the 24-patch grid use the same numbers; only the lights are plain white, the colour comes from the model.</p>',
      Evaluation: '<p>V0, V2 and V3 are recomputed in your browser when the page opens. V1a is checked in <code>node --test</code> against the Python reference; V4 (RGB baseline against the 5 nm spectral reference, per light source) is computed live; V1b is not yet published here.</p>',
      Limitations: `<ul><li>Relative colorimetry only: no fluorescence, polarisation or absolute radiometry.</li>
        <li>The daylight path is an illustrative elevation-to-CCT table, not a sky model, and switches from a blackbody to the CIE D-series at 4000&nbsp;K.</li>
        <li>The cyan patch lies outside sRGB under D65, so its displayed colour is clipped.</li></ul>`,
    },
  });
  return `
    <div class="sp-stage" aria-label="RGB baseline and spectral path compared on the 24 ColorChecker patches">
      <canvas class="sp-canvas" id="sp-canvas"></canvas>
      <span class="sp-tag sp-tag-left" id="sp-tag-l">RGB BASELINE</span><span class="sp-tag sp-tag-right" id="sp-tag-r">SPECTRAL PATH</span>
      <span class="sp-cloth" id="sp-cloth-a">A &middot; measured</span><span class="sp-cloth" id="sp-cloth-b">B &middot; upsampled</span>
      <div class="sp-legend" id="sp-legend" hidden><span>0</span><i></i><span>10+ &Delta;E00</span></div>
      <div class="sp-bar" id="sp-bar" role="slider" aria-label="Split between RGB baseline and spectral path" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" tabindex="0"></div>
    </div>
    ${hud}`;
}
