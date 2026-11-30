import { gsap } from 'gsap';
import { DEG2RAD, SCAN_SECTORS } from '../../math/spatialImagingMath.js';
import { CAL_CENTER_Y } from './constants.js';

/** Switches between the calibration board and the diorama sectors, including the camera moves. */
export function createModes({ root, state, scene, camera, controls, floorGrid, calPlane, rig, scanner, dioramas, animBtn, compass, hud, isAlive }) {
  const { drone, frustum } = rig;
  let isModeTransitioning = false;

  const killTransitionTweens = () => {
    gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
  };

  const syncOrbitLimits = () => {
    if (isModeTransitioning) {
      controls.minDistance = 2.2;
      controls.maxDistance = 130;
      controls.maxPolarAngle = Math.PI * 0.55;
      return;
    }
    const inScan = state.mode === 'scan';
    controls.minDistance = inScan ? 12 : 2.2;
    controls.maxDistance = inScan ? 130 : 9.0;
    controls.maxPolarAngle = inScan ? Math.PI * 0.495 : Math.PI * 0.55;
  };

  const syncSectorVisibility = () => {
    const inScan = state.mode === 'scan';
    calPlane.visible = !inScan;
    floorGrid.position.y = inScan ? -2.52 : 0;
    scene.fog.density = inScan ? 0.0055 : 0.012;
    frustum.group.scale.setScalar(inScan ? 12.0 : 5.0);
    dioramas.show(state.sector, inScan);
    syncOrbitLimits();
    dioramas.setGroundTruthVisible(state.showGroundTruth);
    animBtn.classList.toggle('is-hidden', !inScan);
    compass.setVisible(inScan);
    root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === state.mode));
    root.querySelectorAll('#si-tilt button').forEach((x) => x.classList.toggle('on', !inScan && +x.dataset.t === state.tilt));
    root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', inScan && x.dataset.s === state.sector));
    const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fi;
    root.querySelector('#si-sector-title').textContent = inScan ? `${meta.code} · ${meta.gps}` : 'CAL // 4.0×3.0 m target at 5.0 m';
    root.querySelector('#si-sector-sub').textContent = inScan ? meta.regime : 'Select a sector to scan';
  };

  const transitionToCal = (tiltDeg) => {
    state.tilt = tiltDeg;
    state.mode = 'cal';
    isModeTransitioning = true;
    scanner.clear();
    frustum.group.visible = false;
    syncSectorVisibility();
    killTransitionTweens();
    calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
    gsap.to(drone.position, { ...rig.calibrationPosition(), duration: 0.75, ease: 'power2.inOut' });
    gsap.to(camera.position, { x: -6.9, y: 4.2, z: 7.65, duration: 0.85, ease: 'power2.inOut' });
    gsap.to(controls.target, { x: -0.3, y: CAL_CENTER_Y, z: 1.95, duration: 0.85, ease: 'power2.inOut' });
    gsap.to(state, {
      pitch: 0,
      yaw: 0,
      duration: 0.75,
      ease: 'power2.inOut',
      onUpdate: hud.syncControlsUI,
      onComplete: () => {
        isModeTransitioning = false;
        syncOrbitLimits();
        frustum.group.visible = true;
        scanner.calibrate(tiltDeg);
        scanner.renderMetrics();
      },
    });
  };

  const activateScanSector = (sectorId, animateCam = true, runScan = true) => {
    const meta = SCAN_SECTORS[sectorId] || SCAN_SECTORS.fr;
    const wasCal = state.mode === 'cal';
    state.sector = meta.id;
    state.mode = 'scan';
    scanner.clear();
    rig.syncGimbalNodes();
    root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === 'scan'));
    root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', x.dataset.s === meta.id));
    syncSectorVisibility();
    if (animateCam) {
      const dp = meta.defaultDronePose;
      killTransitionTweens();
      isModeTransitioning = wasCal;
      frustum.group.visible = !wasCal;
      // Climb clear of diorama rooftops before horizontal flight when entering from calibration
      gsap.to(drone.position, { y: dp.y, duration: wasCal ? 0.65 : 1.0, ease: 'power2.out' });
      gsap.to(drone.position, {
        x: dp.x, z: dp.z, duration: 1.15, ease: 'power2.inOut',
        onUpdate: () => {
          hud.syncControlsUI();
          if (!wasCal && runScan) scanner.scan();
        },
        onComplete: () => {
          isModeTransitioning = false;
          syncOrbitLimits();
          frustum.group.visible = true;
          if (isAlive() && runScan) scanner.scan();
        },
      });
      gsap.to(state, { pitch: dp.pitch, yaw: dp.yaw, duration: 1.0, ease: 'power2.inOut', onUpdate: hud.syncControlsUI });
      gsap.to(camera.position, { x: meta.camPose.pos[0], y: meta.camPose.pos[1], z: meta.camPose.pos[2], duration: 1.15, ease: 'power2.inOut' });
      gsap.to(controls.target, { x: meta.camPose.target[0], y: meta.camPose.target[1], z: meta.camPose.target[2], duration: 1.15, ease: 'power2.inOut' });
    } else {
      isModeTransitioning = false;
      syncOrbitLimits();
      frustum.group.visible = true;
      if (runScan) scanner.scan();
    }
  };

  return {
    get isTransitioning() {
      return isModeTransitioning;
    },
    killTransitionTweens,
    syncSectorVisibility,
    transitionToCal,
    activateScanSector,
    dispose() {
      gsap.killTweensOf([drone.position, camera.position, controls.target, calPlane.rotation, state]);
    },
  };
}
