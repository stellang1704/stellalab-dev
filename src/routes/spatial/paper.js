// The Spatial Imaging PDF report. Tables and figures are computed here on CPU ray-cast depth, so they are
// deterministic; the live GPU readback of the page is reported beside them. No DOM, so Node tests can drive it.
import {
  SENSOR_NOISE, backProjectDepthBuffer, evaluateCalibration, intrinsicsFromFov, makeCalibrationPlane,
  noisyPointToPlaneRMSE, opticalToRayDepth, pointToPlaneRMSE, synthesizePlaneDepth,
} from '../../math/spatialImagingMath.js';
import { CAL_DIST, CAL_RANGE, SENSOR } from './constants.js';
import {
  equation, f, figure, frac, lineChart, mi, mn, mo, par, sub, sup, table,
} from '../../core/paperKit.js';

/** A camera on +Z looking down −Z at a target centered on the origin. */
function experiment(distance, tiltDeg, width = SENSOR.W, height = SENSOR.H) {
  const K = intrinsicsFromFov(SENSOR.FOV, width, height);
  const camera = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, distance, 1];
  const plane = makeCalibrationPlane({ tiltDeg });
  const depth = synthesizePlaneDepth(K, camera, plane);
  const evaluate = () => {
    const { points, count } = backProjectDepthBuffer(depth, K, camera);
    return evaluateCalibration(points, count, plane, K, distance);
  };
  return { K, camera, plane, depth, evaluate };
}

const rayDepthRmse = (tilt) => {
  const e = experiment(CAL_DIST, tilt);
  const { points, count } = backProjectDepthBuffer(opticalToRayDepth(e.depth, e.K), e.K, e.camera);
  return pointToPlaneRMSE(points, count, e.plane);
};
const noisyRmse = (distance, tilt) => {
  const e = experiment(distance, tilt);
  return noisyPointToPlaneRMSE(e.depth, e.K, e.camera, e.plane);
};
const sci = (v) => v.toExponential(1);
const mm = (v) => f(v * 1000, 1);

const K_EQ = equation(1, `${sub('f', 'x')}${mo('=')}${sub('f', 'y')}${mo('=')}${frac(`${mi('H')}${mo('/')}${mn(2)}`, `${mi('tan')}${par('(')}${sub('θ', 'v')}${mo('/')}${mn(2)}${par(')')}`)}${mo(',')}<mspace width="1em"/>${par('(')}${sub('c', 'x')}${mo(',')}${sub('c', 'y')}${par(')')}${mo('=')}${par('(')}${mi('W')}${mo('/')}${mn(2)}${mo(',')}${mi('H')}${mo('/')}${mn(2)}${par(')')}`);
const BACK_EQ = equation(2, `${sub('P', 'cam')}${mo('=')}${mi('D')}${mo('·')}${par('(')}${frac(`${mi('u')}${mo('+')}${mn(0.5)}${mo('−')}${sub('c', 'x')}`, sub('f', 'x'))}${mo(',')}<mspace width="0.6em"/>${mo('−')}${frac(`${mi('v')}${mo('+')}${mn(0.5)}${mo('−')}${sub('c', 'y')}`, sub('f', 'y'))}${mo(',')}<mspace width="0.6em"/>${mo('−')}${mn(1)}${par(')')}`);
const RMSE_EQ = equation(3, `${mi('RMSE')}${mo('=')}<msqrt><mrow>${frac(mn(1), mi('N'))}<munder>${mo('∑')}${mi('i')}</munder>${sup(`<mrow>${par('[')}${par('(')}${sub('P', 'i')}${mo('−')}${sub('P', '0')}${par(')')}${mo('·')}<mi mathvariant="bold">n</mi>${par(']')}</mrow>`, mn(2))}</mrow></msqrt>`);
const NOISE_EQ = equation(4, `${sub('σ', 'D')}${mo('=')}${mi('k')}${sup(mi('D'), mn(2))}${mo(',')}<mspace width="1em"/>${mi('k')}${mo('=')}${mn(SENSOR_NOISE.k)}<mspace width="0.3em"/>${sup(mi('m'), `<mrow>${mo('−')}${mn(1)}</mrow>`)}`);

/** `live` holds the page's GPU evaluations of the 0° and 30° targets; either may be missing. */
export function spatialPaper({ live = [], references, commit = 'unknown' }) {
  const poses = [0, 30, 60].map((tilt) => ({ tilt, clean: experiment(CAL_DIST, tilt).evaluate(), wrong: rayDepthRmse(tilt), noisy: noisyRmse(CAL_DIST, tilt) }));
  const distances = Array.from({ length: 16 }, (_, i) => CAL_RANGE.minDist + (i * (CAL_RANGE.maxDist - CAL_RANGE.minDist)) / 15);
  const sweep = [0, 30].map((tilt) => distances.map((d) => [d, noisyRmse(d, tilt) * 1000]));
  const resolutions = [[160, 120], [320, 240], [640, 480], [1280, 960]].map(([w, h]) => ({ w, h, ...experiment(CAL_DIST, 0, w, h).evaluate() }));
  const near = sweep[0][0][1];
  const far = sweep[0].at(-1)[1];
  const gpu = [0, 30].map((tilt, i) => ({ tilt, e: live[i] })).filter((r) => r.e);
  const top = Math.ceil(Math.max(far, SENSOR_NOISE.k * CAL_RANGE.maxDist ** 2 * 1000) / 100) * 100;

  const abstract = `A depth image is only useful if each pixel can be turned back into a metric 3D point. This report tests that step for a simulated pinhole depth sensor with a planar 4.0 &times; 3.0&nbsp;m target. Noise-free depth is recovered to within numerical precision, while feeding ray length in place of optical-axis depth bends the target by <b>${f(poses[0].wrong, 2)}&nbsp;m RMSE</b>. Under a depth-squared noise model the point-to-plane RMSE grows from <b>${mm(near / 1000)}&nbsp;mm</b> at ${CAL_RANGE.minDist}&nbsp;m to <b>${mm(far / 1000)}&nbsp;mm</b> at ${CAL_RANGE.maxDist}&nbsp;m.`;

  const sections = [
    { heading: 'Introduction', html: '<p>A depth sensor reports one distance per pixel. Reconstructing a surface requires the camera model and an agreed meaning of that distance [1]. A wrong convention still produces a plausible point cloud, so it has to be tested, not eyeballed.</p><p>This report asks three questions: is the back-projection consistent with the renderer, can the test detect a wrong depth convention, and how does sensor noise change the error with distance?</p>' },
    { heading: 'Method', html: `<h3>Camera model</h3><p>A ${SENSOR.W} &times; ${SENSOR.H} virtual sensor with vertical field of view &theta;<sub>v</sub> = ${SENSOR.FOV}&deg; uses pinhole intrinsics [1].</p>${K_EQ}
<p><i>D</i> is depth along the optical axis, not the length of the ray. In the OpenGL camera frame (&minus;Z forward, +Y up):</p>${BACK_EQ}<p>The camera&rsquo;s world matrix then maps <i>P</i><sub>cam</sub> to the world.</p>
<h3>Error measures</h3><p>With target center <i>P</i><sub>0</sub> and unit normal <b>n</b>:</p>${RMSE_EQ}<p>&Delta;X and &Delta;Y are the extents of the reconstructed points along the target&rsquo;s axes, compared with 4.0 and 3.0&nbsp;m.</p>
<h3>Noise model</h3><p>Seeded Gaussian noise whose deviation grows with the square of distance, following the behavior reported for consumer depth cameras [2], then quantized to ${SENSOR_NOISE.step * 1000}&nbsp;mm.</p>${NOISE_EQ}<p>The constant corresponds to an assumed stereo sensor (0.1&nbsp;m baseline, 208&nbsp;px focal length, 0.05&nbsp;px disparity noise). It is not a calibration of a real device.</p>` },
    { heading: 'Results', html: `${table(1, ['Tilt', 'RMSE, correct depth (m)', 'RMSE, ray length as depth (m)', 'RMSE with noise (mm)', '&Delta;X / &Delta;Y (m)'], poses.map((p) => [`${p.tilt}&deg;`, p.clean.rmse < 1e-12 ? '&lt; 1e-12' : sci(p.clean.rmse), f(p.wrong, 3), mm(p.noisy), `${f(p.clean.dX, 3)} / ${f(p.clean.dY, 3)}`]), `Target at ${CAL_DIST}&nbsp;m, CPU ray-cast depth.`)}
${gpu.length ? table(2, ['Tilt', 'Points', 'RMSE (m)', '&Delta;X / &Delta;Y (m)'], gpu.map((r) => [`${r.tilt}&deg;`, r.e.count, r.e.rmse < 1e-12 ? '&lt; 1e-12' : sci(r.e.rmse), `${f(r.e.dX, 3)} / ${f(r.e.dY, 3)}`]), 'The same check on depth read back from the GPU in this browser.') : ''}
${table(gpu.length ? 3 : 2, ['Resolution', 'Pixel footprint (m)', '&Delta;X error (m)', '&Delta;Y error (m)'], resolutions.map((r) => [`${r.w} &times; ${r.h}`, f(r.footprint, 4), f(r.errX, 4), f(r.errY, 4)]), `Span error against sensor resolution, 0&deg; target at ${CAL_DIST}&nbsp;m.`)}` },
    { heading: 'Discussion', html: `<p><b>The near-zero clean error is a consistency result, not an accuracy result.</b> The depth is generated with the same camera model that inverts it. It shows that projection and back-projection agree on the depth convention and intrinsics, and says nothing about a physical sensor. A centered, symmetric target also cannot reveal a mirrored image.</p>
<p><b>The test detects a wrong depth convention.</b> Ray length instead of optical-axis depth gives ${f(poses[0].wrong, 2)}&nbsp;m RMSE on the flat target, so the planarity check detects that mistake.</p>
<p><b>Noise grows with distance.</b> Between ${CAL_RANGE.minDist} and ${CAL_RANGE.maxDist}&nbsp;m the distance grows ${f(CAL_RANGE.maxDist / CAL_RANGE.minDist, 1)} times and the noisy RMSE ${f(far / near, 1)} times, close to the square of that ratio (${f((CAL_RANGE.maxDist / CAL_RANGE.minDist) ** 2, 1)}).</p>
<p><b>Tilted targets show a lower RMSE.</b> The error is along the optical axis, and only its component along the target normal counts, a factor near the cosine of the tilt.</p>
<p><b>Span error comes from pixel sampling.</b> Extents are measured between the outermost pixel centers that hit the target, so they fall short by up to about one footprint per edge.</p>` },
    { heading: 'Limitations', html: '<ul><li>Synthetic depth from a virtual camera; no physical sensor, lens distortion, edge artefacts or missing returns.</li><li>One planar target. The city dioramas show coverage and occlusion but carry no per-point error figure.</li><li>Single frame: no multi-view registration or SLAM.</li><li>The noise model is Gaussian and independent per pixel.</li></ul>' },
    { heading: 'Open questions and next steps', html: '<ul><li>Does the depth-squared noise model describe a real depth camera, and with which constant?</li><li>How do lens distortion and missing returns at edges affect the reconstruction?</li><li>How can several views be registered into one model with a measurable error?</li></ul>' },
    { heading: 'Reproducibility', html: `<p>Source: <code>github.com/stellang1704/stellalab-dev</code>, commit <code>${commit}</code>. The computations are in <code>src/math/spatialImagingMath.js</code>; <code>npm test</code> and <code>npm run verify:math</code> check them. The noise generator is seeded (${SENSOR_NOISE.seed}).</p>` },
  ];
  const highlight = `${figure(1, lineChart({ label: 'Noisy RMSE against distance', xTitle: 'Target distance (m)', yTitle: 'RMSE (mm)', xTicks: [CAL_RANGE.minDist, 6, 8, 10, CAL_RANGE.maxDist], yTicks: [0, top / 4, top / 2, (3 * top) / 4, top], series: [{ name: 'Target 0°', colour: '#6346e8', points: sweep[0] }, { name: 'Target 30°', colour: '#d9822b', dash: '7 3', points: sweep[1] }, { name: 'k·d² (model)', colour: '#555', dash: '2 3', points: distances.map((d) => [d, SENSOR_NOISE.k * d * d * 1000]) }] }), 'Point-to-plane RMSE with sensor noise. The dotted curve is Eq.&nbsp;4 evaluated at the target center.')}`;
  return { abstract, highlight, sections, references };
}
