import { caseStudy } from '../../core/ui.js';
import { ARM_SPEC, START_ANGLES_DEG } from '../../math/roboticArmFK.js';
import { POSE_LABELS, POSE_TIPS } from './constants.js';

/** Printed at the end of the PDF report. */
export const REFERENCES = [
  'Craig, J. J. (2005). <i>Introduction to Robotics: Mechanics and Control</i>, 3rd ed. Pearson.',
  'Siciliano, B., Sciavicco, L., Villani, L., Oriolo, G. (2009). <i>Robotics: Modelling, Planning and Control</i>. Springer.',
];

/** Case-study panel markup for Pillar 03. */
export function roboticMarkup() {
  return caseStudy({
    kicker: 'Pillar 03 // Robotic Arm',
    references: REFERENCES,
    name: 'Robotic Arm',
    title: 'Articulated Robotic Arm',
    subtitle: 'A 4-DOF arm on a workbench with a 0.10 m placeholder grid: double-precision (Float64) forward and inverse kinematics, draggable stations, a cutaway view, and a per-link readout of gripper offset and static moment.',
    controls: `
      <p class="hud-controls-hint mono"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v2M8 11.5v2M2.5 8h2M11.5 8h2"/></svg><span><span class="hint-fine">Drag orbit&nbsp;· <span class="hs">Right-drag</span> pan&nbsp;· Scroll zoom&nbsp;· Drag stations&nbsp;· Click a link to inspect&nbsp;· <span class="hs">[&nbsp;]</span> step links&nbsp;· Esc deselect</span><span class="hint-coarse">1-finger orbit&nbsp;· 2-finger pan &amp; zoom&nbsp;· Hold a station to drag&nbsp;· Tap a link to inspect</span></span></p>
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
          <button id="ra-traj-toggle" class="on" data-tip="Show the 3D path of the gripper tip">Trajectory trail</button>
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Stations</span>
        <div class="row" id="ra-stations">
          <button id="ra-snap-toggle" class="on" data-tip="Snap dragged stations to cell centers of the 0.10 m placeholder grid">Grid snap</button>
          <button id="ra-reset-stations" data-tip="Put the stations back in their starting positions">Reset stations</button>
        </div>
      </div>
      <p id="ra-cutaway-note" class="muted mono" style="margin:6px 0 0;font-size:11px;color:var(--text-subtle)" hidden>Illustrative internals, not an engineering design.</p>
      <div class="hud-section-divider">// KINEMATIC &amp; IMPLEMENTATION CONSISTENCY</div>
      <table class="metrics" id="ra-metrics"></table>
      <table class="metrics metrics-fit" id="ra-hud"><tr><td colspan="2" class="muted">Select a link on the arm to inspect it</td></tr></table>`,
    stages: {
      Problem: '<p>An articulated arm chains local transforms, so any frame error carries through to the end-effector. Closed housings hide how the joints are driven, and a fixed pose cannot show how reach and workspace limits change the load on each joint.</p>',
      Objective: '<p>Build a studio-lit 4-DOF arm visualizer combining an implementation consistency check (pure-JS FK against the Three.js scene graph), closed-form 4-DOF IK over draggable stations, a cutaway view with kinematic overlays, and per-link telemetry.</p>',
      'Technical Approach': `<ul><li><code>T0n = T01 &middot; T12 &middot; &hellip; &middot; T(n&minus;1)n</code>, <code>T = Translate(offset) &middot; Rot(axis, &theta;)</code>, Float64 pure JS. The residual <code>e = &Vert;P_FK &minus; P_three&Vert;<sub>2</sub></code> is an implementation consistency check (pure-JS FK against the Three.js scene graph); the arm is self-defined, not checked against a robot datasheet or DH table.</li>
        <li>Closed-form positional IK (<code>solveArmIK</code>, <code>&le; 10<sup>&minus;9</sup> m</code>) for a shoulder set <code>0.30 m</code> behind the yaw axis. It considers both elbow branches, yaw in either direction (one full turn each way) and grasp angles from straight down to horizontal, for stations on the <code>0.10 m</code> placeholder grid between radius <code>0.55 m</code> and <code>1.85 m</code>.</li>
        <li>A short collision-free motion is chosen from a fixed set of candidate paths, checked against a simplified model at &le; 0.05&deg; samples. A dragged station&rsquo;s clamping fork turns and slides to the placeholder hole that points most nearly away from the arm.</li>
        <li>The cutaway removes the covers: pinions turn at their drive ratios, jaws ride their racks, and the joint chain is drawn in its own plane with the three pitch axes crossing it. Selecting a link reports its gripper offset <code>L_&perp;,i</code> (the horizontal lever arm) and nominal static moment <code>&tau;_i = |a_i &middot; (r_i &times; F)|</code> (a nominal <code>2.5 kg</code> at the gripper, without the arm&rsquo;s own weight; <code>0 N&middot;m</code> on the vertical base yaw axis).</li></ul>`,
      Implementation: '<p class="muted">Arm and workbench workcell modelled in Blender and shipped as Draco <code>.glb</code> files with a baked ambient-occlusion atlas, themed PBR surfaces, studio image-based lighting (PMREM), violet/emerald FK overlays, and GSAP + IK trajectory animation.</p>',
      Evaluation: '<p>Live FK-vs-<code>matrixWorld</code> consistency residual, IK reachability status, and per-link gripper-offset and static-moment telemetry are shown above and exported to <code>window.__STELLALAB_TELEMETRY__</code>. They are checked by <code>npm run verify:math</code> and <code>node --test</code>.</p>',
      Limitations: '<ul><li>4-DOF IK solves target position with constrained wrist pitch (not arbitrary 6-DOF orientation). Collision checks use simplified shapes; there are no rigid-body dynamics or link self-weight inertia.</li><li>Internals are a simplified, illustrative layout: they show where motors, shafts, gears and wiring sit and how the driven gears follow the joints, but they are not an engineering design. Torque, gear ratios, strength, backlash and cable flex are not sized or simulated.</li></ul>',
    },
  });
}
