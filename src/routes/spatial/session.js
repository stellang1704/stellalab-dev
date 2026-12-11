import { gsap } from 'gsap';
import { Vector3 } from 'three';
import { DEG2RAD, SCAN_SECTORS } from '../../math/spatialImagingMath.js';
import { getTheme } from '../../core/theme.js';
import { isCompactOrPortrait } from '../../core/hudShell.js';
import { hudFreeAspect, responsiveCameraDistanceScale, scaleCameraFromTarget } from '../../core/viewport.js';
import { CAL_CAM_POS, CAL_CAM_TARGET, CAL_DIST, RES_PRESETS } from './constants.js';

/** Canonical initial state for a Spatial Imaging session. */
export function createSpatialState() {
  return {
    mode: 'cal',
    sector: 'fi',
    tilt: 0,
    alt: 1.5,
    calDist: CAL_DIST,
    wrongDepth: false,
    noise: false,
    hologram: true,
    pitch: 0,
    yaw: 0,
    resIndex: 1,
    stride: 1,
    showGroundTruth: true,
    showPip: true,
    animPaused: false,
    calib: {},
    lastCount: 0,
  };
}

/** Pure PiP auto-hide/restore policy when toggling between calibration and diorama on compact viewports. */
export function resolvePipAutoVisibility({ fromMode, toMode, showPip, pipAutoHidden, compact }) {
  if (toMode === 'scan' && fromMode === 'cal' && showPip && compact) {
    return { showPip: false, pipAutoHidden: true, changed: true };
  }
  if (toMode === 'cal' && pipAutoHidden) {
    return { showPip: true, pipAutoHidden: false, changed: true };
  }
  return { showPip, pipAutoHidden, changed: false };
}

/**
 * Deep Spatial Imaging session module.
 * Owns mode/sector transitions, drone HUD mirroring, PiP auto-hide invariants, and GSAP tween
 * cancellation behind one intent-level interface.
 */
export function createSpatialSession({
  root, state, scene, camera, controls, floorGrid, calPlane, rig, scanner, dioramas,
  monitor, compass, isAlive, syncViewOffset,
}) {
  const { drone, frustum } = rig;
  const { pip, animBtn } = monitor;
  let isModeTransitioning = false;
  let pipAutoHidden = false;

  const altSlider = root.querySelector('#si-alt');
  const altOut = root.querySelector('#si-alt-o');
  const pitchSlider = root.querySelector('#si-pitch');
  const yawSlider = root.querySelector('#si-yaw');
  const pitchOut = root.querySelector('#si-pitch-o');
  const yawOut = root.querySelector('#si-yaw-o');
  const strideSlider = root.querySelector('#si-stride');
  const strideOut = root.querySelector('#si-stride-o');
  const distSlider = root.querySelector('#si-dist');
  const angleSlider = root.querySelector('#si-angle');
  const wrongDepthBtn = root.querySelector('#si-wrong-depth');
  const noiseBtn = root.querySelector('#si-noise');

  const syncControlsUI = () => {
    distSlider.value = state.calDist;
    root.querySelector('#si-dist-o').textContent = `${state.calDist.toFixed(1)} m`;
    angleSlider.value = state.tilt;
    root.querySelector('#si-angle-o').textContent = `${state.tilt}°`;
    wrongDepthBtn.classList.toggle('on', state.wrongDepth);
    wrongDepthBtn.setAttribute('aria-pressed', String(state.wrongDepth));
    noiseBtn.classList.toggle('on', state.noise);
    noiseBtn.setAttribute('aria-pressed', String(state.noise));
    state.alt = drone.position.y;
    altSlider.value = state.alt.toFixed(1);
    altOut.textContent = `${state.alt.toFixed(1)} m`;
    pitchSlider.value = Math.round(state.pitch);
    yawSlider.value = Math.round(state.yaw);
    pitchOut.textContent = `${Math.round(state.pitch)}°`;
    yawOut.textContent = `${Math.round(state.yaw)}°`;
    strideSlider.value = state.resIndex;
    strideOut.textContent = (RES_PRESETS[state.resIndex] || RES_PRESETS[1]).label;
    rig.applyGimbal(state);
  };

  const setCalibrationPose = () => {
    rig.syncGimbalNodes();
    const { x, y, z } = rig.calibrationPosition();
    drone.position.set(x, y, z);
    drone.rotation.set(0, 0, 0);
    state.alt = y;
    state.pitch = 0;
    state.yaw = 0;
    syncControlsUI();
  };

  const setPipVisible = (visible, { manual = false } = {}) => {
    if (manual) pipAutoHidden = false;
    state.showPip = visible;
    pip.classList.toggle('is-hidden', !visible);
    root.querySelector('#si-pip-toggle')?.classList.toggle('on', visible);
    if (visible) scanner.redrawMonitor();
    syncViewOffset();
  };

  const killTransitionTweens = () => {
    gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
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

  const endTransition = () => {
    isModeTransitioning = false;
    syncOrbitLimits();
    frustum.group.visible = true;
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

  const retest = () => {
    scanner.calibrate();
    scanner.renderMetrics();
    syncSectorVisibility();
  };

  const transitionToCal = (tiltDeg) => {
    const prevMode = state.mode;
    state.tilt = tiltDeg;
    state.mode = 'cal';
    const pipNext = resolvePipAutoVisibility({
      fromMode: prevMode, toMode: 'cal', showPip: state.showPip, pipAutoHidden,
      compact: isCompactOrPortrait(innerWidth, innerHeight),
    });
    pipAutoHidden = pipNext.pipAutoHidden;
    if (pipNext.changed) setPipVisible(pipNext.showPip);

    killTransitionTweens();
    isModeTransitioning = true;
    scanner.clear();
    frustum.group.visible = false;
    syncSectorVisibility();
    calPlane.position.z = CAL_DIST - state.calDist;
    calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
    gsap.to(drone.position, { ...rig.calibrationPosition(), duration: 0.75, ease: 'power2.inOut' });
    gsap.to(state, { pitch: 0, yaw: 0, duration: 0.75, ease: 'power2.inOut', onUpdate: syncControlsUI });
    const calEye = scaleCameraFromTarget(CAL_CAM_POS, CAL_CAM_TARGET, responsiveCameraDistanceScale(hudFreeAspect(innerWidth, innerHeight)));
    gsap.to(controls.target, { x: CAL_CAM_TARGET[0], y: CAL_CAM_TARGET[1], z: CAL_CAM_TARGET[2], duration: 0.85, ease: 'power2.inOut' });
    gsap.to(camera.position, {
      x: calEye[0], y: calEye[1], z: calEye[2], duration: 0.85, ease: 'power2.inOut',
      onComplete: () => {
        endTransition();
        scanner.calibrate();
        scanner.renderMetrics();
        syncSectorVisibility();
      },
    });
  };

  const activateScanSector = (sectorId) => {
    const meta = SCAN_SECTORS[sectorId] || SCAN_SECTORS.fr;
    const prevMode = state.mode;
    const wasCal = prevMode === 'cal';
    state.sector = meta.id;
    state.mode = 'scan';
    state.wrongDepth = false;
    scanner.clear();
    rig.syncGimbalNodes();
    killTransitionTweens();
    isModeTransitioning = wasCal || isModeTransitioning;
    frustum.group.visible = !isModeTransitioning;

    const pipNext = resolvePipAutoVisibility({
      fromMode: prevMode, toMode: 'scan', showPip: state.showPip, pipAutoHidden,
      compact: isCompactOrPortrait(innerWidth, innerHeight),
    });
    pipAutoHidden = pipNext.pipAutoHidden;
    if (pipNext.changed) setPipVisible(pipNext.showPip);

    syncSectorVisibility();
    const dp = meta.defaultDronePose;
    gsap.to(drone.position, { y: dp.y, duration: wasCal ? 0.65 : 1.0, ease: 'power2.out' });
    gsap.to(drone.position, {
      x: dp.x, z: dp.z, duration: 1.15, ease: 'power2.inOut',
      onUpdate: () => {
        syncControlsUI();
        if (!isModeTransitioning) scanner.scan();
      },
    });
    gsap.to(state, { pitch: dp.pitch, yaw: dp.yaw, duration: 1.0, ease: 'power2.inOut', onUpdate: syncControlsUI });
    const { pos, target } = meta.camPose;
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
    syncControlsUI,
    setCalibrationPose,
    setPipVisible,
    syncOrbitLimits,
    syncHologram,
    syncSectorVisibility,
    transitionToCal,
    activateScanSector,
    setTargetPreset(tiltDeg) {
      state.calDist = CAL_DIST;
      state.tilt = tiltDeg;
      if (state.mode === 'scan') transitionToCal(tiltDeg);
      else retest();
    },
    setTargetParam(key, value) {
      state[key] = value;
      retest();
    },
    toggleNoise() {
      state.noise = !state.noise;
      retest();
    },
    toggleWrongDepth() {
      state.wrongDepth = !state.wrongDepth;
      retest();
    },
    setGroundTruth(visible) {
      state.showGroundTruth = visible;
      root.querySelector('#si-wire-toggle')?.classList.toggle('on', visible);
      dioramas.setGroundTruthVisible(visible);
    },
    setHologram(on) {
      state.hologram = on;
      syncHologram();
    },
    toggleAnimPaused() {
      state.animPaused = !state.animPaused;
      animBtn.classList.toggle('is-paused', state.animPaused);
      animBtn.setAttribute('aria-pressed', String(state.animPaused));
      animBtn.querySelector('.si-anim-label').textContent = state.animPaused ? 'Resume animation' : 'Pause animation';
      if (!state.animPaused && state.mode === 'scan') scanner.scan();
    },
    setAltitude(nextY) {
      gsap.killTweensOf(drone.position, 'y');
      dioramas.moveDrone(state.sector, drone.position, new Vector3(0, nextY - drone.position.y, 0));
      syncControlsUI();
      scanner.scan();
    },
    setGimbal(axis, deg) {
      gsap.killTweensOf(state, axis);
      state[axis] = deg;
      syncControlsUI();
      scanner.scan();
    },
    applyResolution(resIdx) {
      scanner.setResolution(resIdx);
      syncControlsUI();
      if (state.mode === 'cal') {
        scanner.calibrate(state.tilt);
        scanner.renderMetrics();
      } else {
        scanner.scan();
      }
    },
    dispose() {
      gsap.killTweensOf([drone.position, camera.position, controls.target, calPlane.rotation, state]);
    },
  };
}
