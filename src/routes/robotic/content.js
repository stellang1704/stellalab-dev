import { caseStudy } from '../../core/ui.js';
import { ARM_SPEC, START_ANGLES_DEG } from '../../math/roboticArmFK.js';
import { POSE_LABELS, POSE_TIPS } from './constants.js';

/** Case-study panel markup for Pillar 03. */
export function roboticMarkup() {
  return caseStudy({
    kicker: 'Pillar 03 // Robotic Kinematics',
    name: 'Robotic Arm',
    title: 'Articulated Robotic Arm',
    subtitle: 'Studio-lit 4-DOF arm visualizer on an optical breadboard &mdash; Float64 FK/IK, draggable calibration stations, a cutaway view, and horizontal reach &amp; nominal static-moment telemetry.',
    controls: `
      <p class="hud-controls-hint mono"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2"/></svg><span><span class="hint-fine">Drag orbit · Right-drag pan · Scroll zoom · Drag stations · Click a link to inspect · [ ] step links · Esc deselect</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom · Hold a station to drag · Tap a link to inspect</span></span></p>
      ${ARM_SPEC.joints.map((j, i) => `<label>${j.name}<input type="range" data-j="${i}" min="${j.limitsDeg[0]}" max="${j.limitsDeg[1]}" value="${START_ANGLES_DEG[i]}" step="1"/><output id="ra-o${i}">${START_ANGLES_DEG[i]}°</output></label>`).join('')}
      <div id="ra-station-warn" class="hud-warn" style="display:none;"></div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Target pose</span>
        <div class="hud-cta-grid-4" id="ra-poses">${['Home', 'Pick', 'Reach', 'Inspect'].map((p) => `<button data-p="${p}" data-tip="${POSE_TIPS[p]}">${POSE_LABELS[p]}</button>`).join('')}</div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Overlays</span>
        <div class="row" id="ra-toggles">
          <button id="ra-cutaway-toggle" aria-pressed="false" data-tip="Take the covers off and draw the kinematic chain over the open arm">Cutaway</button>
          <button id="ra-traj-toggle" class="on" data-tip="Sweeping 3D end-effector path">Trajectory Trail</button>
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Stations</span>
        <div class="row" id="ra-stations">
          <button id="ra-snap-toggle" class="on" data-tip="Snap dragged stations to cell centres of the 0.10 m hole grid">Grid Snap</button>
          <button id="ra-reset-stations" data-tip="Restore canonical station positions">Reset Stations</button>
        </div>
      </div>
      <p id="ra-cutaway-note" class="muted mono" style="margin:6px 0 0;font-size:11px;color:var(--text-subtle)" hidden>Illustrative internals, not an engineering design.</p>
      <div class="hud-section-divider">// KINEMATIC &amp; SCENE GRAPH VALIDATION</div>
      <table class="metrics" id="ra-metrics"></table>
      <table class="metrics metrics-fit" id="ra-hud"><tr><td colspan="2" class="muted">Click the arm to inspect a link</td></tr></table>`,
    stages: {
      Problem: '<p>Articulated mechanisms chain local transforms where any frame error propagates to the end-effector, while closed housings hide how the joints are driven and static presets fail to show how workspace limits and reach reshape joint lever-arm loads.</p>',
      Objective: '<p>Build a studio-lit 4-DOF arm visualizer combining live Float64 FK validation, closed-form 4-DOF IK over draggable breadboard stations, a cutaway view with kinematic overlays, and per-link telemetry.</p>',
      'Technical Approach': `<ul><li><code>T0n = T01 &middot; T12 &middot; &hellip; &middot; T(n&minus;1)n</code>, <code>T = Translate(offset) &middot; Rot(axis, &theta;)</code>, Float64 pure JS; <code>e = &Vert;P_FK &minus; P_three&Vert;&sub2; &le; 10&supmin;&sup9; m</code>.</li>
        <li>Closed-form 4-DOF positional IK (<code>solveArmIK</code>, <code>&le; 10&supmin;&sup5; m</code>) for a shoulder set <code>0.30 m</code> behind the yaw axis: it solves forward and backward-reaching yaw (one full turn either way), grasp angles from straight down to horizontal and elbow-up/down branches over stations on a <code>0.10 m</code> hole grid, between radius <code>0.55 m</code> and <code>1.85 m</code>.</li>
        <li>The quickest collision-free motion is played, planned against a simplified model of spheres, boxes and cylinders measured from the models. A dragged station&rsquo;s clamping fork turns and slides to the tapped hole that points most nearly away from the arm.</li>
        <li>The cutaway removes the covers: pinions turn at their drive ratios, jaws ride their racks, and the joint chain is drawn in its own plane with the three pitch axes crossing it. Clicking a link reports horizontal reach <code>L_&perp;,i</code> &amp; nominal static moment <code>&tau;_i = |a_i &middot; (r_i &times; F)|</code> (a nominal <code>2.5 kg</code> at the gripper, without the arm&rsquo;s own weight; <code>0 N&middot;m</code> on the vertical base yaw axis).</li></ul>`,
      Implementation: '<p class="muted">Arm and optical breadboard workcell modelled in Blender and shipped as Draco <code>.glb</code> files with a baked ambient-occlusion atlas, themed PBR surfaces, wrap-around studio PMREM lighting, violet/emerald FK overlays, and GSAP + IK trajectory animation.</p>',
      Evaluation: '<p>Live FK-vs-<code>matrixWorld</code> consistency residual, IK reachability status, and joint reach &amp; static-moment telemetry are shown above and exported to <code>window.__STELLALAB_TELEMETRY__</code>, verified by <code>verify-3d-math</code> and <code>node --test</code>.</p>',
      Limitations: '<ul><li>4-DOF IK solves target position with constrained wrist pitch (not arbitrary 6-DOF orientation). Collision checks use simplified shapes; there are no rigid-body dynamics or link self-weight inertia.</li><li>Internals are a simplified, illustrative layout: they show where motors, shafts, gears and wiring sit and how the driven gears follow the joints, but they are not an engineering design. Torque, gear ratios, strength, backlash and cable flex are not sized or simulated.</li></ul>',
    },
  });
}
