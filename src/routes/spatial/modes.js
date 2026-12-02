import { gsap } from 'gsap';
import { DEG2RAD, SCAN_SECTORS } from '../../math/spatialImagingMath.js';
import { getTheme } from '../../core/theme.js';
import { isCompactOrPortrait } from '../../core/ui.js';
import { responsiveCameraDistanceScale, scaleCameraFromTarget } from '../../core/viewport.js';
import { CAL_CAM_POS, CAL_CAM_TARGET, CAL_DIST } from './constants.js';

/** Switches between the calibration board and the diorama sectors, including the camera moves. */
export function createModes({ root, state, scene, camera, controls, floorGrid, calPlane, rig, scanner, dioramas, animBtn, compass, hud, isAlive, setPipVisible, syncViewOffset }) {
  const { drone, frustum } = rig;
  let isModeTransitioning = false;
  let pipAutoHidden = false;

  const killTransitionTweens = () => {
    gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
  };

  // Runs when the camera move ends. Sliders never cancel that tween, so a transition cannot get stuck.
  const endTransition = () => {
    isModeTransitioning = false;
    syncOrbitLimits();
    frustum.group.visible = true;
  };

  const syncOrbitLimits = () => {
    const aspectPull = responsiveCameraDistanceScale(camera.aspect);
    // 71.4 m diorama has a 101 m diagonal; scale max zoom-out by 1/aspect on portrait viewports so all 4 corners fit.
    const scanMax = Math.round(140 / Math.min(Math.max(camera.aspect, 0.45), 1.0));
    const calMax = Math.round(14 * Math.min(aspectPull, 1.8));
    if (isModeTransitioning) {
      controls.minDistance = 2.2;
      controls.maxDistance = scanMax;
      controls.maxPolarAngle = Math.PI * 0.55;
      return;
    }
    const inScan = state.mode === 'scan';
    controls.minDistance = inScan ? 12 : 2.2;
    controls.maxDistance = inScan ? scanMax : calMax;
    controls.maxPolarAngle = inScan ? Math.PI * 0.495 : Math.PI * 0.55;
  };

  const syncHologram = () => {
    const inScan = state.mode === 'scan';
    const on = inScan && state.hologram;
    dioramas.setHologram(on, getTheme() === 'dark');
    scanner.setHologram(on);
    root.querySelector('#si-style-row').hidden = !inScan;
    root.querySelectorAll('#si-style button').forEach((x) => {
      const selected = (x.dataset.style === 'holo') === state.hologram;
      x.classList.toggle('on', selected);
      x.setAttribute('aria-pressed', String(selected));
    });
  };

  const syncSectorVisibility = () => {
    const inScan = state.mode === 'scan';
    calPlane.visible = !inScan;
    floorGrid.position.y = inScan ? -2.52 : 0;
    scene.fog.density = inScan ? 0.0055 : 0.012;
    frustum.group.scale.setScalar(inScan ? 12.0 : state.calDist);
    dioramas.show(state.sector, inScan);
    syncHologram();
    syncOrbitLimits();
    dioramas.setGroundTruthVisible(state.showGroundTruth);
    animBtn.classList.toggle('is-hidden', !inScan);
    compass.setVisible(inScan);
    syncViewOffset?.();
    root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === state.mode));
    const atPreset = !inScan && state.calDist === CAL_DIST;
    root.querySelectorAll('#si-tilt button').forEach((x) => x.classList.toggle('on', atPreset && +x.dataset.t === state.tilt));
    root.querySelectorAll('[data-mode-only]').forEach((x) => { x.hidden = x.dataset.modeOnly !== state.mode; });
    root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', inScan && x.dataset.s === state.sector));
    const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fi;
    root.querySelector('#si-sector-title').textContent = inScan
      ? `${meta.code} · ${meta.gps}`
      : `TEST // 4.0×3.0 m target · ${state.calDist.toFixed(1)} m · ${state.tilt}°`;
    root.querySelector('#si-sector-sub').textContent = inScan ? meta.regime : 'Move the target, or select a sector to scan';
  };

  const transitionToCal = (tiltDeg) => {
    state.tilt = tiltDeg;
    state.mode = 'cal';
    if (pipAutoHidden) {
      pipAutoHidden = false;
      setPipVisible?.(true);
    }
    killTransitionTweens();
    isModeTransitioning = true;
    scanner.clear();
    frustum.group.visible = false;
    syncSectorVisibility();
    calPlane.position.z = CAL_DIST - state.calDist;
    calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
    gsap.to(drone.position, { ...rig.calibrationPosition(), duration: 0.75, ease: 'power2.inOut' });
    gsap.to(state, { pitch: 0, yaw: 0, duration: 0.75, ease: 'power2.inOut', onUpdate: hud.syncControlsUI });
    const calEye = scaleCameraFromTarget(CAL_CAM_POS, CAL_CAM_TARGET, responsiveCameraDistanceScale(camera.aspect));
    gsap.to(controls.target, { x: CAL_CAM_TARGET[0], y: CAL_CAM_TARGET[1], z: CAL_CAM_TARGET[2], duration: 0.85, ease: 'power2.inOut' });
    gsap.to(camera.position, {
      x: calEye[0], y: calEye[1], z: calEye[2], duration: 0.85, ease: 'power2.inOut',
      onComplete: () => {
        endTransition();
        scanner.calibrate(); // reads the current state, so changes made during the move are kept
        scanner.renderMetrics();
        syncSectorVisibility();
      },
    });
  };

  const activateScanSector = (sectorId) => {
    const meta = SCAN_SECTORS[sectorId] || SCAN_SECTORS.fr;
    const wasCal = state.mode === 'cal';
    state.sector = meta.id;
    state.mode = 'scan';
    state.wrongDepth = false;
    scanner.clear();
    rig.syncGimbalNodes();
    killTransitionTweens();
    // Set before syncing: the tighter scan orbit limits would otherwise snap the camera at take-off.
    isModeTransitioning = wasCal || isModeTransitioning;
    frustum.group.visible = !isModeTransitioning;
    // On compact/portrait viewports, auto-hide Z-Depth in diorama mode so it does not stack on top of the compass.
    if (wasCal && state.showPip && isCompactOrPortrait(innerWidth, innerHeight)) {
      pipAutoHidden = true;
      setPipVisible?.(false);
    }
    syncSectorVisibility();
    const dp = meta.defaultDronePose;
    // Climb clear of diorama rooftops before horizontal flight when entering from the accuracy test
    gsap.to(drone.position, { y: dp.y, duration: wasCal ? 0.65 : 1.0, ease: 'power2.out' });
    gsap.to(drone.position, {
      x: dp.x, z: dp.z, duration: 1.15, ease: 'power2.inOut',
      onUpdate: () => {
        hud.syncControlsUI();
        if (!isModeTransitioning) scanner.scan();
      },
    });
    gsap.to(state, { pitch: dp.pitch, yaw: dp.yaw, duration: 1.0, ease: 'power2.inOut', onUpdate: hud.syncControlsUI });
    const { pos, target } = meta.camPose;
    // The hologram is framed as a whole block; narrow viewports pull back to keep horizontal framing intact.
    const aspectPull = responsiveCameraDistanceScale(camera.aspect, { refAspect: 1.15, maxPull: state.hologram ? 1.45 : 2.1 });
    const pull = (state.hologram ? 1.75 : 1) * aspectPull;
    const eye = scaleCameraFromTarget(pos, target, pull);
    gsap.to(controls.target, { x: target[0], y: target[1], z: target[2], duration: 1.15, ease: 'power2.inOut' });
    gsap.to(camera.position, {
      x: eye[0], y: eye[1], z: eye[2], duration: 1.15, ease: 'power2.inOut',
      onComplete: () => {
        endTransition();
        if (isAlive()) scanner.scan();
      },
    });
  };

  return {
    get isTransitioning() {
      return isModeTransitioning;
    },
    syncOrbitLimits,
    syncSectorVisibility,
    syncHologram,
    transitionToCal,
    activateScanSector,
    dispose() {
      gsap.killTweensOf([drone.position, camera.position, controls.target, calPlane.rotation, state]);
    },
  };
}
