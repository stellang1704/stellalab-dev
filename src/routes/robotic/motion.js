import { gsap } from 'gsap';
import { clampJointSweep, computeGripHalfWidth, endEffectorPosition, motionTiming, planStationPose, samplePoseTrajectory } from '../../math/roboticArmFK.js';
import { D2R, labelStations, TRAJ_MAX_PTS } from './constants.js';

/** Joint sliders, pose buttons, station reset and the animated, collision-checked motion between poses. */
export function createMotion({ root, angles, arm, stations, overlays, update }) {
  const { gripperRefs } = arm;
  let poseTween = null;
  let gripTween = null;

  const warnEl = root.querySelector('#ra-station-warn');
  const setWarning = (msg) => {
    if (!warnEl) return;
    warnEl.textContent = msg || '';
    warnEl.style.display = msg ? 'block' : 'none';
  };

  const sliders = [...root.querySelectorAll('input[data-j]')];
  const syncSliders = () => sliders.forEach((s, i) => (s.value = angles[i]));
  sliders.forEach((s) => s.addEventListener('input', () => {
    poseTween?.kill();
    root.querySelectorAll('#ra-poses button').forEach((btn) => btn.classList.remove('on'));
    const jIdx = +s.dataset.j;
    const res = clampJointSweep(angles, jIdx, +s.value, { stations: stations.list() });
    if (res.clamped) {
      s.value = res.angleDeg;
      setWarning(res.message);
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

  const gripperState = { halfWidth: gripperRefs.restInnerHalfGap };
  const syncGripper = () => {
    const delta = gripperState.halfWidth - gripperRefs.restInnerHalfGap;
    const d = gripperRefs.dirL ?? -1;
    if (gripperRefs.left) gripperRefs.left.position.z = gripperRefs.baseLeftZ + d * delta;
    if (gripperRefs.right) gripperRefs.right.position.z = gripperRefs.baseRightZ - d * delta;
  };

  let activePose = 'Home';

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

    const targetHalfW = targetStationId && stations.byId[targetStationId]?.payloadHalfExtents
      ? computeGripHalfWidth(destDeg, stations.byId[targetStationId].payloadHalfExtents) + 0.002
      : gripperRefs.restInnerHalfGap;
    const openHalfW = Math.min(0.145, targetHalfW + 0.030);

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
    stations.reset();
    setWarning(activePose === 'Home' ? '' : animateToPose(activePose));
  });

  return {
    get activePose() {
      return activePose;
    },
    animateToPose,
    setWarning,
    dispose() {
      poseTween?.kill();
      gripTween?.kill();
    },
  };
}
