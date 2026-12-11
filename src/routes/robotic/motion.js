import { gsap } from 'gsap';
import { setRouteMetrics } from '../../core/telemetry.js';
import { fmt } from '../../core/ui.js';
import {
  ARM_SPEC,
  clampJointSweep,
  computeGripHalfWidth,
  endEffectorPosition,
  GRIP_HALF_GAP,
  motionTiming,
  planStationPose,
  samplePoseTrajectory,
  START_ANGLES_DEG,
  validateStationPlacement,
  VALIDATION_CONFIGS_DEG,
  IK_TEST_TARGETS,
  ikResidual,
  ikValidation,
} from '../../math/roboticArmFK.js';
import { D2R, labelStations, PAYLOAD_GRIP, TRAJ_MAX_PTS } from './constants.js';

/** Extra half gap (m) that takes the jaws clear of a payload. */
const JAW_CLEARANCE = 0.025;
/** Half gap (m) while the arm waits above a station. */
const OPEN_HALF_GAP = 0.062;

/**
 * Deep Workcell Controller module.
 * Owns joint angles, FK validation & HUD readout, pose/gripper animation, and station drag
 * validation/rollback behind one intent-level interface.
 */
export function createMotion({ root, angles, arm, stations, overlays, inspector }) {
  let poseTween = null;
  let gripTween = null;

  let validationMax = 0;
  for (const cfg of VALIDATION_CONFIGS_DEG) {
    cfg.forEach((d, i) => (angles[i] = d));
    arm.setAngles(angles);
    validationMax = Math.max(validationMax, arm.measure(cfg).e);
  }
  START_ANGLES_DEG.forEach((d, i) => (angles[i] = d));
  arm.setAngles(angles);
  const ikMax = ikValidation().max;

  const update = (pushTrail = false) => {
    arm.setAngles(angles);
    const m = arm.measure(angles);
    const ikE = ikResidual(m.pFK, angles);
    overlays.updateKinematics(m.rad);
    if (pushTrail) overlays.pushTrailPoint(m.pFK);
    document.getElementById('ra-metrics').innerHTML = `
      <tr><td>P_FK (pure JS)</td><td>${m.pFK.map((x) => x.toFixed(4)).join(', ')}</td></tr>
      <tr><td>P_three (matrixWorld)</td><td>${m.pThree.map((x) => x.toFixed(4)).join(', ')}</td></tr>
      <tr><td>e = ‖P_FK − P_three‖₂</td><td class="${m.e <= 1e-5 ? 'pass' : 'fail'}">${fmt(m.e)} m</td></tr>
      <tr><td>max e (${VALIDATION_CONFIGS_DEG.length} configs)</td><td class="${validationMax <= 1e-5 ? 'pass' : 'fail'}">${fmt(validationMax)} m</td></tr>
      <tr><td>IK residual ‖P − FK(IK(P))‖₂</td>${ikE === null ? '<td class="fail">unreachable (outside workspace)</td>' : `<td class="${ikE <= 1e-9 ? 'pass' : 'fail'}">${fmt(ikE)} m</td>`}</tr>
      <tr><td>max IK residual (${IK_TEST_TARGETS.length} targets)</td><td class="${ikMax <= 1e-9 ? 'pass' : 'fail'}">${fmt(ikMax)} m</td></tr>`;
    ARM_SPEC.joints.forEach((_, i) => { document.getElementById(`ra-o${i}`).textContent = `${Math.round(angles[i])}°`; });
    inspector.refresh();
    setRouteMetrics('robotic-arm', { anglesDeg: [...angles], pFK: m.pFK, pThree: m.pThree, fkError: m.e, fkErrorValidationMax: validationMax, ikResidual: ikE, ikResidualValidationMax: ikMax });
  };

  const warnEl = root.querySelector('#ra-station-warn');
  const setWarning = (msg) => {
    if (!warnEl) return;
    warnEl.textContent = msg || '';
    warnEl.style.display = msg ? 'block' : 'none';
  };

  // The arm starts above a station with open jaws, in no named pose.
  const gripperState = { halfWidth: OPEN_HALF_GAP };
  const syncGripper = () => arm.setGripper(gripperState.halfWidth);
  syncGripper();
  let activePose = null;
  let holding = false;

  /** Opens the jaws if they are closed on a payload. */
  const releaseJaws = () => {
    if (!holding) return;
    holding = false;
    gripTween?.kill();
    const halfWidth = Math.min(GRIP_HALF_GAP.max, gripperState.halfWidth + JAW_CLEARANCE);
    gripTween = gsap.to(gripperState, { halfWidth, duration: 0.2, ease: 'power2.out', onUpdate: syncGripper });
  };

  const sliders = [...root.querySelectorAll('input[data-j]')];
  const syncSliders = () => sliders.forEach((s, i) => (s.value = angles[i]));
  sliders.forEach((s) => s.addEventListener('input', () => {
    poseTween?.kill();
    releaseJaws();
    // A hand-moved arm is no longer at a station, so dragging one must not treat it as held.
    activePose = null;
    root.querySelectorAll('#ra-poses button').forEach((btn) => btn.classList.remove('on'));
    const jIdx = +s.dataset.j;
    const res = clampJointSweep(angles, jIdx, +s.value, { stations: stations.list() });
    if (res.clamped) {
      s.value = res.angleDeg;
      setWarning(labelStations(res.message));
    } else {
      setWarning('');
    }
    const movedDeg = Math.abs(res.angleDeg - angles[jIdx]);
    if (movedDeg > 1e-4) {
      const nextAngles = [...angles];
      nextAngles[jIdx] = res.angleDeg;
      const arcSteps = Math.max(1, Math.min(16, Math.ceil(movedDeg / 2)));
      const arc = samplePoseTrajectory(angles, nextAngles, arcSteps);
      for (let k = 1; k <= arcSteps; k++) {
        overlays.pushTrailPoint([arc[k * 3], arc[k * 3 + 1], arc[k * 3 + 2]]);
      }
      angles[jIdx] = res.angleDeg;
      update(false);
    }
  }));

  /** Starts the motion to a pose. Returns null, or the reason the pose cannot be reached. */
  const animateToPose = (pose) => {
    const { motion, targetStationId, message } = planStationPose(pose, [...angles], stations.list());
    if (!motion) return labelStations(message);
    const destDeg = motion[motion.length - 1];
    const stride = Math.max(1, Math.ceil(motion.length / (TRAJ_MAX_PTS - 1)));
    const trailPts = motion.filter((_, i) => i % stride === 0 || i === motion.length - 1);
    const trail = new Float32Array(trailPts.length * 3);
    trailPts.forEach((q, i) => trail.set(endEffectorPosition(q.map((d) => d * D2R)), i * 3));
    overlays.setTrajectory(trail);

    const grip = targetStationId ? PAYLOAD_GRIP[targetStationId] : null;
    const targetHalfW = grip
      ? (grip.radius ?? computeGripHalfWidth(destDeg, grip.halfExtents)) + 0.002
      : GRIP_HALF_GAP.rest;
    // Open clear of whatever is held now and of whatever comes next, then close on arrival.
    const openHalfW = Math.min(GRIP_HALF_GAP.max, Math.max(holding ? gripperState.halfWidth : 0, targetHalfW) + JAW_CLEARANCE);
    holding = Boolean(grip);

    const prog = { t: 0 };
    poseTween?.kill();
    gripTween?.kill();
    // The same speed limits apply to every move, so longer paths simply take longer.
    const timing = motionTiming(motion);
    gripTween = gsap.timeline()
      .to(gripperState, { halfWidth: openHalfW, duration: 0.25, ease: 'power2.out', onUpdate: syncGripper })
      .to(gripperState, { halfWidth: targetHalfW, duration: 0.3, ease: 'power2.inOut', onUpdate: syncGripper }, Math.max(0.25, timing.duration - 0.3));

    poseTween = gsap.to(prog, {
      t: timing.duration,
      duration: timing.duration,
      ease: 'none',
      onUpdate: () => {
        const u = timing.indexAt(prog.t);
        const i = Math.min(motion.length - 2, Math.floor(u));
        const f = u - i;
        const a = motion[i];
        const b = motion[i + 1] ?? a;
        a.forEach((v, k) => (angles[k] = v + (b[k] - v) * f));
        syncSliders();
        update(false);
      },
    });
    return null;
  };

  root.querySelector('#ra-poses').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    // A blocked target never latches: the highlight and activePose only change after a verified path exists.
    const pose = b.dataset.p;
    const error = animateToPose(pose);
    setWarning(error);
    if (error) return;
    activePose = pose;
    root.querySelectorAll('#ra-poses button').forEach((btn) => btn.classList.toggle('on', btn === b));
  });

  root.querySelector('#ra-reset-stations').addEventListener('click', () => {
    releaseJaws();
    stations.reset();
    setWarning(activePose && activePose !== 'Home' ? animateToPose(activePose) : '');
  });

  return {
    update,
    beginStationDrag(stationId) {
      if (activePose === stationId) releaseJaws();
    },
    previewStationDrag(station, candPos) {
      const check = validateStationPlacement(
        station.id,
        candPos,
        stations.othersThan(station.id),
        undefined,
        { armDeg: [...angles], held: activePose === station.id },
      );
      setWarning(check.valid ? '' : labelStations(check.message));
      return check.valid;
    },
    commitStationDrag(station, lastValidPos, startPos) {
      station.pos = [...lastValidPos];
      stations.show(station, lastValidPos);
      setWarning('');
      if (activePose === station.id) {
        const error = animateToPose(station.id);
        if (error) {
          // Never leave the tracked station in a spot the arm cannot reach: put it back.
          station.pos = [...startPos];
          stations.show(station, startPos);
          setWarning(`${error.replace(/\.$/, '')} — station moved back.`);
        }
      }
    },
    dispose() {
      poseTween?.kill();
      gripTween?.kill();
    },
  };
}
