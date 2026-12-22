import { caseStudy } from '../../core/ui.js';
import { CAL_RANGE, SECTOR_LIST } from './constants.js';

/** Printed at the end of the PDF report. */
export const REFERENCES = [
  'Hartley, R., Zisserman, A. (2004). <i>Multiple View Geometry in Computer Vision</i>, 2nd ed. Cambridge University Press (pinhole camera model).',
  'Khoshelham, K., Elberink, S. O. (2012). Accuracy and resolution of Kinect depth data for indoor mapping applications. <i>Sensors</i> 12(2), 1437&ndash;1454 (depth noise growing with the square of distance).',
];

/** Case-study panel markup for Pillar 02. */
export function spatialMarkup() {
  return caseStudy({
    kicker: 'Pillar 02 // Spatial Imaging',
    references: REFERENCES,
    name: 'Spatial Imaging',
    title: 'Drone Spatial Scanning & Reconstruction',
    subtitle: 'Real-time virtual depth sensor &rarr; 2D Z-depth feed &rarr; back-projected 3D point cloud over four city dioramas.',
    controls: `
      <p class="hud-controls-hint mono"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2"/></svg><span><span class="hint-fine">Drag orbit&nbsp;· <span class="hs">Right-drag</span> pan&nbsp;· Scroll zoom<span data-mode-only="scan" hidden>&nbsp;· WASD/QE fly</span></span><span class="hint-coarse">1-finger orbit&nbsp;· 2-finger pan &amp; zoom<span data-mode-only="scan" hidden>&nbsp;· Drag compass to fly</span></span></span></p>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Mode</span>
        <div class="row" id="si-mode"><button data-m="cal" class="on" data-tip="Back-projection check: move a 4.0 × 3.0 m planar target and check RMSE &amp; spans">Projection consistency test</button><button data-m="scan" data-tip="Fly the drone over four city dioramas">Diorama scan</button></div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Target</span>
        <div class="row" id="si-tilt"><button data-t="0" class="on" data-tip="Reference pose: fronto-parallel target at 5.0 m">0° plane</button><button data-t="30" data-tip="Reference pose: 30° yaw-tilted target at 5.0 m">30° tilt</button></div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Scan sector</span>
        <div class="hud-cta-grid-2" id="si-sector">${SECTOR_LIST.map((s) => `<button data-s="${s.id}" data-tip="${s.code} — ${s.regime}">${s.shortLabel}</button>`).join('')}</div>
      </div>
      <div class="hud-cta-row" id="si-style-row" hidden>
        <span class="hud-cta-label">Render style</span>
        <div class="hud-cta-grid-2" id="si-style">
          <button type="button" data-style="matte" aria-pressed="false" data-tip="Shaded architectural maquette">Matte</button>
          <button type="button" data-style="holo" class="on" aria-pressed="true" data-tip="Glass-and-edge hologram with a scan sweep">Hologram</button>
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Overlays</span>
        <div class="hud-cta-grid-2" id="si-overlays">
          <button id="si-wire-toggle" class="on" data-tip="Toggle ground-truth maquette geometry">Ground truth</button>
          <button id="si-pip-toggle" class="on" data-tip="Toggle live 2D Z-depth sensor monitor">Z-depth feed</button>
        </div>
      </div>
      <div id="si-sector-info" style="display:flex;flex-direction:column;gap:3px;margin:6px 0 2px;padding-top:10px;border-top:var(--border-hairline)">
        <span id="si-sector-title" class="mono" style="color:var(--accent-secondary);font-size:11.5px">TEST // 4.0×3.0 m target · 5.0 m · 0°</span>
        <span id="si-sector-sub" class="mono" style="font-size:11px;color:var(--text-subtle)">Move the target, or select a sector to scan</span>
      </div>
      <label data-mode-only="cal">Target distance <input id="si-dist" type="range" min="${CAL_RANGE.minDist}" max="${CAL_RANGE.maxDist}" step="0.1" value="5" /><output id="si-dist-o">5.0 m</output></label>
      <label data-mode-only="cal">Target angle <input id="si-angle" type="range" min="-${CAL_RANGE.maxTilt}" max="${CAL_RANGE.maxTilt}" step="1" value="0" /><output id="si-angle-o">0°</output></label>
      <div class="row" data-mode-only="cal"><button id="si-wrong-depth" type="button" aria-pressed="false" data-tip="Use Euclidean ray length as depth and watch the flat target bend">Wrong depth convention</button><button id="si-noise" type="button" aria-pressed="false" data-tip="Add seeded depth noise (sigma = k&middot;z&sup2;) and 16-bit quantization, and report clean and noisy RMSE">Sensor noise</button></div>
      <label data-mode-only="scan" hidden>Drone altitude <input id="si-alt" type="range" min="1.5" max="55" step="0.5" value="1.5" /><output id="si-alt-o">1.5 m</output></label>
      <label data-mode-only="scan" hidden>Gimbal pitch <input id="si-pitch" type="range" min="-90" max="30" step="1" value="0" /><output id="si-pitch-o">0°</output></label>
      <label data-mode-only="scan" hidden>Drone heading <input id="si-yaw" type="range" min="-180" max="180" step="1" value="0" /><output id="si-yaw-o">0°</output></label>
      <label>Scan resolution <input id="si-stride" type="range" min="0" max="4" step="1" value="1" /><output id="si-stride-o">320×240</output></label>
      <div class="hud-section-divider" data-mode-only="cal">// PROJECTION CONSISTENCY</div>
      <table class="metrics" id="si-metrics" data-mode-only="cal"></table>`,
    stages: {
      Problem: '<p>How does a camera sensor turn pixels into metric 3D geometry across very different scenes (courtyards, rolling terrain, viaducts, oblique roofs), and how can projection consistency be tested and occlusion voids be inspected visually?</p>',
      Objective: '<p>Simulate a real-time drone-mounted depth sensor, stream a live 2D Z-depth feed alongside ground-truth maquette geometry, and test resolution- and stride-aware projection consistency with a back-projection check.</p>',
      'Technical Approach': `<ul>
        <li>Depth pass: <code>D(u,v) = &minus;z_view</code> into a <code>FloatType</code> target (no DEPTH_ATTACHMENT readback), rows flipped bottom-to-top.</li>
        <li><code>x = (u+0.5&minus;cx)/fx&middot;D</code>, <code>y = &minus;(v+0.5&minus;cy)/fy&middot;D</code>, <code>z = &minus;D</code> (OpenGL &minus;Z forward, +Y up), <code>fx = fy = (H/2)/tan(FOV/2)</code>, <code>(cx, cy) = (W/2, H/2)</code> on the centered virtual sensor.</li>
        <li><code>P_world = camera.matrixWorld &middot; P_cam</code> across 5 resolution tiers (<code>160&times;120</code> to <code>1280&times;960</code>) with hardware-risk guard &amp; buffer reuse.</li>
        <li>Ground truth: dioramas (glass-and-edge hologram or matte maquette) that double as depth occluders, 4-plane box-clipped <code>Anim_*</code> vehicles, and theme-adaptive HDR Bloom / deep-ink point shaders.</li></ul>`,
      Implementation: '<p class="muted">Preallocated CPU readback buffers and a movable 4.0 &times; 3.0 m planar target. Four city dioramas modeled in Blender and exported as Draco <code>.glb</code> files (25&ndash;31k triangles each), with <code>Anim_*</code> trams, trains, cars and boats checked at build time not to intersect the scenery. A hand-flown drone (<code>WASD/QE</code>) that stops at walls and roofs, with a compass and an in-scene heading marker. A sculpted multi-material <code>drone.glb</code> (motion-blur rotors, studio IBL, lens-aligned frustum) and a live 2D Z-depth monitor.</p>',
      Evaluation: '<p>4.0 &times; 3.0 m target at 5.0 m (0&deg; and 30&deg;): point-to-plane RMSE (&le; 1e-4 m) checks projection invertibility under idealized noise-free <code>FloatType</code> depth, and reconstructed &Delta;X/&Delta;Y vs. ground truth bounded by stride-aware pixel footprint. Negative control (<code>npm run verify:math</code>, synthetic depth): feeding Euclidean ray length in place of optical-axis <code>D</code> bends the flat target (RMSE &asymp; 0.24 m on the 0&deg; plane), so the planarity check is shown to catch a wrong depth convention. In the projection consistency test the target moves from 4.5 to 12 m and &plusmn;60&deg;, and a toggle applies that wrong convention live. A second toggle adds a seeded sensor-noise model (Gaussian depth noise with &sigma; = 2.4e-3&middot;z&sup2; plus 16-bit, 1 mm quantization) and reports the clean and noisy RMSE side by side.</p>',
      Limitations: '<ul><li>Single-frame real-time frustum reconstruction (no multi-frame SLAM / ICP accumulation) so occlusion voids can be inspected visually.</li><li>Synthetic depth from a virtual camera &mdash; no physical LiDAR, drone hardware, or photogrammetric <code>.las</code>/<code>.ply</code> export.</li><li>The projection consistency test runs on the flat target only. The diorama scans show occlusion and coverage but carry no per-point error figure, and the depth is noise-free unless the Sensor noise toggle is on (a simple z&sup2; model, not a calibrated sensor).</li><li>The drone is a kinematic fly camera: its collision is a sphere against the scene triangles, with no flight dynamics, wind or battery.</li></ul>',
    },
  });
}
