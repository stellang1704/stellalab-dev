import { caseStudy } from '../../core/ui.js';
import { ARM_POSES_DEG, ARM_SPEC } from '../../math/roboticArmFK.js';
import { POSE_LABELS, POSE_TIPS } from './constants.js';

/** Case-study panel markup for Pillar 03. */
export function roboticMarkup() {
  return caseStudy({
    kicker: 'Pillar 03 // Forward &amp; Inverse Kinematics &middot; X-Ray Visualizer',
    name: 'Robotic Arm',
    title: 'Articulated Robotic Arm',
    subtitle: 'Studio-lit 4-DOF arm visualizer on an optical breadboard &mdash; Float64 FK/IK, draggable calibration stations, X-ray shell view, and horizontal reach &amp; nominal static-moment telemetry.',
    controls: `
      ${ARM_SPEC.joints.map((j, i) => `<label>${j.name}<input type="range" data-j="${i}" min="${j.limitsDeg[0]}" max="${j.limitsDeg[1]}" value="0" step="1"/><output id="ra-o${i}">0°</output></label>`).join('')}
      <div class="hud-cta-row">
        <span class="hud-cta-label">Target pose</span>
        <div class="hud-cta-grid-4" id="ra-poses">${Object.keys(ARM_POSES_DEG).map((p) => `<button data-p="${p}" class="${p === 'Home' ? 'on' : ''}" data-tip="${POSE_TIPS[p]}">${POSE_LABELS[p]}</button>`).join('')}</div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Overlays</span>
        <div class="row" id="ra-toggles">
          <button id="ra-vec-toggle" data-tip="Translucent ghost shell revealing the kinematic skeleton, joint arcs &amp; emerald triad">X-Ray</button>
          <button id="ra-traj-toggle" class="on" data-tip="Sweeping 3D end-effector path">Trajectory Trail</button>
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Stations</span>
        <div class="row" id="ra-stations">
          <button id="ra-snap-toggle" class="on" data-tip="Snap dragged pedestals to 0.15 m breadboard holes">Grid Snap</button>
          <button id="ra-reset-stations" data-tip="Restore canonical station positions">Reset Stations</button>
        </div>
      </div>
      <div id="ra-station-warn" class="hud-warn" style="display:none;"></div>
      <p class="muted mono" style="margin:6px 0 0;font-size:11px;color:var(--text-subtle)">Controls: <span class="hint-fine">Drag: orbit · Right-drag: pan · Scroll: zoom · Drag pedestals</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom · Drag pedestals</span></p>
      <div class="hud-section-divider">// KINEMATIC &amp; SCENE GRAPH VALIDATION</div>
      <table class="metrics" id="ra-metrics"></table>
      <table class="metrics" id="ra-hud"><tr><td class="muted">Click a shell or internal gear to inspect</td><td></td></tr></table>`,
    stages: {
      Problem: '<p>Articulated mechanisms chain local transforms where any frame error propagates to the end-effector, while opaque housings hide internal harmonic drives and static presets fail to show how workspace limits and reach reshape joint lever-arm loads.</p>',
      Objective: '<p>Build a studio-lit 4-DOF arm visualizer combining live Float64 FK validation, closed-form 4-DOF IK over draggable breadboard stations, an X-ray view with kinematic overlays, and through-shell part telemetry.</p>',
      'Technical Approach': `<ul><li><code>T0n = T01 &middot; T12 &middot; &hellip; &middot; T(n&minus;1)n</code>, <code>T = Translate(offset) &middot; Rot(axis, &theta;)</code>, Float64 pure JS; <code>e = &Vert;P_FK &minus; P_three&Vert;&sub2; &le; 10&supmin;&sup9; m</code>.</li>
        <li>Closed-form 4-DOF positional IK (<code>solveArmIK</code>, <code>&le; 10&supmin;&sup6; m</code>) evaluates yaw, wrist-pitch, and elbow-up/down branches over draggable stations with <code>0.15 m</code> M6 breadboard grid snap, base keep-out (<code>r &ge; 0.55 m</code>), and <code>1.87 m</code> reach guardrails.</li>
        <li>Toggleable X-Ray mode turns the arm into a translucent Fresnel ghost shell (no depth write) that reveals the <code>frames[0..3]</code> kinematic skeleton and joint arcs, depth-tested against stations; through-shell Raycaster reports horizontal reach <code>L_&perp;,i</code> &amp; nominal static moment <code>&tau;_i = |a_i &middot; (r_i &times; F)|</code> (end-effector payload only; <code>0 N&middot;m</code> on vertical base yaw).</li></ul>`,
      Implementation: '<p class="muted">UV-mapped Draco <code>.glb</code> CAD assemblies (arm + optical breadboard workcell) with procedural brushed-metal normal/roughness maps, wrap-around studio PMREM lighting, violet/emerald FK overlays, and GSAP + IK trajectory animation.</p>',
      Evaluation: '<p>Live FK-vs-<code>matrixWorld</code> consistency residual, IK reachability status, and joint reach &amp; static-moment telemetry are shown above and exported to <code>window.__STELLALAB_TELEMETRY__</code>, verified by <code>verify-3d-math</code> and <code>node --test</code>.</p>',
      Limitations: '<ul><li>4-DOF IK solves target position with constrained wrist pitch (not arbitrary 6-DOF orientation); no rigid-body dynamics, link self-weight inertia, or obstacle collision physics.</li><li>Internal gears and actuators are illustrative: gear rotation is a visual ratio of joint angle, with no torque transmission or backlash model.</li></ul>',
    },
  });
}
