// The Robotic Arm PDF report: fixed test poses and targets, so it does not depend on where the arm was left.
// No DOM; the page passes in the comparison against its own scene graph.
import {
  ARM_SPEC, IK_TEST_TARGETS, IK_UNREACHABLE_TARGETS, NOMINAL_PAYLOAD_N, VALIDATION_CONFIGS_DEG,
  computeJointTelemetry, endEffectorPosition, ikResidual, ikValidation, isPoseSafe,
} from '../../math/roboticArmFK.js';
import {
  equation, f, figure, frac, line, lineChart, mi, mn, mo, par, sub, sup, svg, table, text,
} from '../../core/paperKit.js';

const D2R = Math.PI / 180;
const sci = (v) => v.toExponential(1);
const [L1, L2, L3] = [ARM_SPEC.joints[2].offset[1], ARM_SPEC.joints[3].offset[1], ARM_SPEC.endEffectorOffset[1]];
const moment = (deg) => computeJointTelemetry(deg.map((d) => d * D2R)).joints;

/** Side view of the gripper positions reached with the base fixed, split by the collision check. */
function workspaceChart() {
  const x = (v) => 320 + v * 90;
  const y = (v) => 270 - v * 90;
  const dots = { true: '', false: '' };
  for (let a = -90; a <= 90; a += 9) for (let b = -135; b <= 135; b += 11.25) for (const c of [-90, -45, 0, 45, 90]) {
    const q = [0, a, b, c];
    const [px, py] = endEffectorPosition(q.map((d) => d * D2R));
    if (py < -0.6) continue;
    const safe = isPoseSafe(q).safe;
    // The arm reaches towards −X at zero yaw; x is mirrored so that forward points right.
    dots[safe] += `<circle cx="${f(x(-px), 1)}" cy="${f(y(py), 1)}" r="1.3"/>`;
  }
  const ticks = [-2, -1, 0, 1, 2].map((v) => text(x(v), y(0) + 66, v, 'middle')).join('') + [0, 1, 2].map((v) => text(20, y(v) + 4, v)).join('');
  return svg(360, 'Sampled workspace', `<g fill="#c9ccd4">${dots.false}</g><g fill="#6346e8">${dots.true}</g>${line(40, y(0), 600, y(0), '#666')}${ticks}${text(10, 14, 'Height (m)')}${text(320, 356, 'Horizontal distance from the base axis (m)', 'middle')}`);
}

const FK_EQ = equation(1, `${sub('T', '0n')}${mo('=')}<munderover>${mo('∏')}<mrow>${mi('i')}${mo('=')}${mn(1)}</mrow>${mi('n')}</munderover>${mi('Trans')}${par('(')}${sub('o', 'i')}${par(')')}${mi('Rot')}${par('(')}${sub('a', 'i')}${mo(',')}${sub('θ', 'i')}${par(')')}${mo('·')}${mi('Trans')}${par('(')}${sub('o', 'ee')}${par(')')}`);
const IK_EQ = equation(2, `${mi('cos')}${sub('θ', '2')}${mo('=')}${frac(`${sup(sub('u', 'w'), mn(2))}${mo('+')}${sup(sub('v', 'w'), mn(2))}${mo('−')}${sup(sub('L', '1'), mn(2))}${mo('−')}${sup(sub('L', '2'), mn(2))}`, `${mn(2)}${sub('L', '1')}${sub('L', '2')}`)}`);
const IK_EQ2 = equation(3, `${sub('θ', '1')}${mo('=')}${mi('atan2')}${par('(')}${sub('u', 'w')}${mo(',')}${sub('v', 'w')}${par(')')}${mo('−')}${mi('atan2')}${par('(')}${sub('L', '2')}${mi('sin')}${sub('θ', '2')}${mo(',')}${sub('L', '1')}${mo('+')}${sub('L', '2')}${mi('cos')}${sub('θ', '2')}${par(')')}${mo(',')}<mspace width="1em"/>${sub('θ', '3')}${mo('=')}${mi('φ')}${mo('−')}${sub('θ', '1')}${mo('−')}${sub('θ', '2')}`);
const TAU_EQ = equation(4, `${sub('τ', 'i')}${mo('=')}${par('|')}${sub('a', 'i')}${mo('·')}${par('(')}${sub('r', 'i')}${mo('×')}${mi('F')}${par(')')}${par('|')}`);

/** `measure(anglesDeg)` returns the page's own { e } for that pose: pure-JS FK against the Three.js scene graph. */
export function roboticPaper({ measure, references, commit = 'unknown' }) {
  const fk = VALIDATION_CONFIGS_DEG.map((q) => ({ q, p: endEffectorPosition(q.map((d) => d * D2R)), e: measure(q).e }));
  const fkMax = Math.max(...fk.map((r) => r.e));
  const ik = ikValidation();
  const rejected = IK_UNREACHABLE_TARGETS.filter((t) => ikResidual(t) === null).length;
  const sweep = Array.from({ length: 19 }, (_, i) => i * 5);
  const shoulder = (elbow) => sweep.map((a) => [a, moment([0, a, elbow, 0])[1].staticTorqueNm]);
  const stretched = moment([0, 90, 0, 0])[1].staticTorqueNm;
  const top = Math.ceil(stretched / 20) * 20;

  const abstract = `A robotic-arm visualizer is only trustworthy if the pose it draws is the pose it computes. This report describes the kinematics of a self-defined 4-DOF arm and checks them. Pure-JavaScript forward kinematics agrees with the rendered scene graph to <b>${sci(fkMax)}&nbsp;m</b>. A closed-form inverse solver reaches ${ik.reachable} of ${ik.count} test targets with a residual of at most <b>${sci(ik.max)}&nbsp;m</b>. With a ${f(NOMINAL_PAYLOAD_N / 9.81, 1)}&nbsp;kg payload the static shoulder moment peaks at <b>${f(stretched, 1)}&nbsp;N&middot;m</b> with the arm stretched out.`;

  const sections = [
    { heading: 'Introduction', html: '<p>An articulated arm chains local transforms, so an error in any frame propagates to the gripper [1]. Placing the gripper on a target requires the inverse problem, which can have several solutions or none.</p><p>This report asks whether two separately written implementations of the forward chain agree, whether the inverse solutions reproduce their targets, and how the load on the joints changes with pose.</p>' },
    { heading: 'Method', html: `${table(1, ['Joint', 'Axis', 'Offset from parent (m)', 'Range (&deg;)'], ARM_SPEC.joints.map((j) => [j.name, j.axis.toUpperCase(), j.offset.join(', '), `${j.limitsDeg[0]} to ${j.limitsDeg[1]}`]), `Arm definition. The tool point is ${L3}&nbsp;m beyond the wrist.`)}
<h3>Forward kinematics</h3><p>Each joint contributes a translation to its origin and a rotation about its axis, multiplied in order in double-precision arithmetic [1].</p>${FK_EQ}
<h3>Inverse kinematics</h3><p>The base yaw turns the arm plane towards the target. For a chosen tool angle &phi; the wrist position (<i>u<sub>w</sub></i>, <i>v<sub>w</sub></i>) in that plane follows, leaving a two-link problem with <i>L</i><sub>1</sub> = ${L1}&nbsp;m and <i>L</i><sub>2</sub> = ${L2}&nbsp;m [2].</p>${IK_EQ}${IK_EQ2}<p>Both elbow directions and both yaw directions are tried over a set of tool angles. Candidates outside the joint limits or in collision are discarded.</p>
<h3>Collision and load</h3><p>Links are approximated by chains of spheres and tested against boxes and cylinders for the base, the table and the stations. The static moment about joint <i>i</i> is taken for the payload weight <i>F</i> alone, with <i>r<sub>i</sub></i> running from the joint to the gripper.</p>${TAU_EQ}` },
    { heading: 'Results', html: `${table(2, ['Joint angles (&deg;)', 'Gripper position (m)', 'Difference (m)'], fk.map((r) => [r.q.join(', '), r.p.map((v) => f(v, 4)).join(', '), sci(r.e)]), 'Pure-JS forward kinematics against the Three.js scene graph.')}
${table(3, ['Check', 'Result'], [['Targets solved', `${ik.reachable} of ${ik.count}`], ['Largest residual &Vert;P &minus; FK(IK(P))&Vert;', `${sci(ik.max)} m`], ['Impossible targets rejected', `${rejected} of ${IK_UNREACHABLE_TARGETS.length}`]], 'Inverse kinematics on the fixed target set.')}
${figure(2, lineChart({ label: 'Shoulder moment', xTitle: 'Shoulder angle θ1 (°)', yTitle: 'τ (N·m)', xTicks: [0, 30, 60, 90], yTicks: [0, top / 4, top / 2, (3 * top) / 4, top], series: [{ name: 'Elbow straight', colour: '#6346e8', points: shoulder(0) }, { name: 'Elbow at 90°', colour: '#d9822b', dash: '7 3', points: shoulder(90) }] }), 'Static shoulder moment from the payload, wrist straight.')}` },
    { heading: 'Discussion', html: `<p><b>The forward check is a consistency check.</b> Both chains are built from the same definition. The check catches wrong multiplication order, axis or offset in the scene, but not a wrong definition.</p>
<p><b>The inverse residual is likewise internal.</b> Solutions are verified with the forward model they were derived from.</p>
<p><b>Some targets have no accepted pose.</b> ${ik.count - ik.reachable} of the test targets have no accepted pose under the joint limits, the tool-angle restriction and the collision model. This experiment does not separate those causes.</p>
<p><b>The load depends on the pose.</b> The moment follows the horizontal lever arm. With the elbow straight it rises from zero to its maximum as the shoulder leans over; with the elbow at 90&deg; it is higher near upright and lower near horizontal.</p>` },
    { heading: 'Limitations', html: '<ul><li>4-DOF: the solver fixes the position and restricts the tool angle; it does not control full orientation.</li><li>Self-defined geometry, not a manufacturer&rsquo;s robot or datasheet.</li><li>No link self-weight, dynamics, gear ratios, backlash or compliance; the moments are not suitable for sizing motors.</li><li>Collision checks use simplified shapes at sampled poses.</li></ul>' },
    { heading: 'Open questions and next steps', html: '<ul><li>How large is the moment once the weight of the links is included?</li><li>How would the solver change if the tool orientation also had to be controlled?</li><li>How far would a real arm deviate from this model because of backlash and compliance?</li></ul>' },
    { heading: 'Reproducibility', html: `<p>Source: <code>github.com/stellang1704/stellalab-dev</code>, commit <code>${commit}</code>. The computations are in <code>src/math/roboticArmFK.js</code> and <code>armCollision.js</code>; the ${IK_TEST_TARGETS.length} targets are defined there. <code>npm test</code> and <code>npm run verify:math</code> check them.</p>` },
  ];
  const highlight = `${figure(1, workspaceChart(), 'Gripper positions sampled with the base fixed (side view). Violet poses pass the collision check without stations; gray poses hit the table or the arm itself. A violet point can cover a gray one.')}`;
  return { abstract, highlight, sections, references };
}
