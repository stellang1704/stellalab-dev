import { caseStudy } from '../../core/ui.js';
import { LIGHTING_SCENARIOS } from '../../math/lightspaceMath.js';
import { NAV_HINTS, WAYPOINTS } from './constants.js';

/** Case-study panel markup for Pillar 01. */
export function lightspaceMarkup() {
  const controlsHTML = `
    <div class="hud-cta-row">
      <span class="hud-cta-label">Scenario</span>
      <div class="hud-cta-grid-2" id="ls-scen">
        ${Object.values(LIGHTING_SCENARIOS).map((s) => `<button data-s="${s.id}" class="${s.id === 'daylight' ? 'on' : ''}" data-tip="${s.sunElevationDeg}° elevation · ${s.sunAzimuthDeg}° azimuth">${s.label}</button>`).join('')}
      </div>
    </div>
    <label>Sun azimuth <input id="ls-az" type="range" min="0" max="360" step="1" /><output id="ls-az-o"></output></label>
    <label>Sun elevation <input id="ls-el" type="range" min="-10" max="90" step="1" /><output id="ls-el-o"></output></label>
    <div class="hud-cta-row">
      <span class="hud-cta-label">Navigation</span>
      <div class="hud-cta-stack">
        <div class="hud-cta-grid-3" id="ls-nav-mode">
          <button data-nav="dollhouse" class="on" data-tip="Overhead 360° orbit with ceiling cutaway">Cutaway</button>
          <button data-nav="click" data-tip="Raycast floor target &amp; GSAP camera glide">Raycast</button>
          <button data-nav="wasd" data-tip="First-person WASD walkthrough on floor colliders">FPS</button>
        </div>
        <div class="hud-cta-grid-2" id="ls-cutaway-floor">
          <button data-floor="all" class="on" data-tip="Show both duplex levels with ceiling cutaway">Level 1 &amp; 2</button>
          <button data-floor="l1" data-tip="Section cut at Y = 2.85 m to inspect Level 1">Level 1 Only</button>
        </div>
        <p class="hud-nav-hint" id="ls-nav-hint">${NAV_HINTS.dollhouse}</p>
      </div>
    </div>
    <div class="hud-cta-row">
      <span class="hud-cta-label">Waypoints</span>
      <div class="hud-cta-grid-4" id="ls-view">
        ${Object.entries(WAYPOINTS).map(([k, w]) => `<button data-v="${k}" data-tip="Glide camera to ${k}">${w.label}</button>`).join('')}
      </div>
    </div>
    <div class="hud-cta-row">
      <span class="hud-cta-label">Overlay</span>
      <div class="row"><button id="ls-heat" data-tip="White-clay false-color irradiance proxy (not calibrated lux)">Relative illuminance heatmap</button></div>
    </div>
    <div class="hud-cta-row">
      <span class="hud-cta-label">WebXR</span>
      <div class="row"><button id="ls-vr" disabled data-tip="Checking WebXR immersive-vr support...">Enter VR</button></div>
    </div>
    <div class="hud-section-divider">// GPU &amp; RADIOMETRIC VALIDATION</div>
    <table class="metrics" id="ls-metrics"></table>`;

  return caseStudy({
    kicker: 'Pillar 01 // Real-Time Lighting & Spatial Illumination',
    name: 'Lightspace',
    title: 'Hybrid Architectural Lighting',
    subtitle: 'Architectural Lightspace (rooftop duplex penthouse) — 4-state time-of-day lighting, 3-mode &amp; WebXR interactive tour, and GPU radiometric validation.',
    controls: controlsHTML,
    stages: {
      Problem: '<p>Offline GI is physically rich but static; discrete lightmap swaps pop abruptly when scrubbing sun elevation, while uncalibrated fill leaks sky light indoors. A rooftop double-height duplex spanning high noon, daylight, golden hour, and night needs smooth direct-to-indirect lighting transitions and intuitive multi-mode navigation in a browser.</p>',
      Objective: '<p>Pair 4 curated lighting states (High Noon, Natural Daylight, Golden Hour, Night Gathering) with smooth horizon fade and <code>uv1</code> lightmaps, provide <code>Cutaway</code> (Level 1 &amp; 2 / Level 1 Only), <code>Raycast</code>, <code>FPS</code>, and WebXR <code>immersive-vr</code> navigation, and verify the renderer’s physical falloff model on GPU.</p>',
      'Technical Approach': `<ul><li>Linear sRGB working space &rarr; ACES Filmic tone mapping; 4 curated states (75&deg;, 40&deg;, 12&deg;, &minus;8&deg;) with <code>smoothstep(0&deg;&ndash;12&deg;)</code> horizon fade.</li>
        <li>6-zone Draco <code>penthouse.glb</code> (<code>LM_struct1</code>, <code>LM_struct2</code> + cutaway <code>Ceiling</code> sharing <code>LM_struct2</code> UV1, <code>LM_living</code>, <code>LM_kitchen</code>, <code>LM_bed1</code>, <code>LM_circ</code> + <code>NoLM_*</code>) and rooftop <code>city_env.glb</code> skyline with <code>uv1</code> lightmaps (<code>aoMap = null</code>).</li>
        <li>DirectionalLight + PCFShadowMap paired with eased GSAP transitions (<code>power4.inOut</code> / <code>power3.inOut</code>).</li>
        <li>3-mode tour: <code>Cutaway</code> (constrained orbit + <code>Y = 2.85 m</code> Level 1 section clip), <code>Raycast</code> (<code>Collider_Floor</code> ray-glide), and <code>FPS</code> (WASD eye-level walkthrough), plus WebXR <code>immersive-vr</code> controller teleportation.</li>
        <li>Heatmap: per-material white clay override preserving <code>uv1</code> <code>lightMap</code> against a fixed reference scale.</li>
        <li>Validation: <code>E_rel &prop; I&middot;cos&theta;/d&sup2;</code>, PointLight(decay 2, distance 0), FloatType readback before tone mapping.</li></ul>`,
      Implementation: '<p class="muted">Draco <code>penthouse.glb</code> and <code>city_env.glb</code> load in parallel via the shared <code>LoadingManager</code> with hidden procedural fallbacks, paired with a WebXR <code>local-floor</code> <code>cameraRig</code> for <code>Collider_Floor</code> teleportation; currently using 4 procedural <code>uv1</code> placeholder lightmaps while awaiting the 24 Cycles <code>.ktx2</code> bakes and continuous 2-texture GLSL elevation bracketing (&minus;10&deg; to 90&deg;).</p>',
      Evaluation: '<p>Live GPU readback results are shown in the metrics table above (also exported to <code>window.__STELLALAB_TELEMETRY__</code>).</p>',
      Limitations: '<ul><li>Placeholder <code>uv1</code> lightmaps currently swap per scenario until the 6-zone Cycles <code>.ktx2</code> bakes and 2-texture GLSL mix land.</li><li>Static GI captures sky indirect bounce only (no dynamic direct-sun bounce recomputation when rotating sun azimuth).</li><li>WebXR <code>immersive-vr</code> requires a WebXR-capable headset or browser emulator (unavailable on Safari iOS or standard desktop browsers without XR).</li><li>No real-time planar or screen-space reflections (SSR); relative, uncalibrated illumination visualization proxy &mdash; no photometric lux metering claims.</li></ul>',
    },
  });
}
