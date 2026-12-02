import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { createHeldKeys } from '../core/heldKeys.js';
import { renderRouteErrorMarkup } from '../core/notFoundView.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset, createWasdCompass, isCompactOrPortrait, setSmoothViewOffset } from '../core/ui.js';
import { responsiveCameraDistanceScale, scaleCameraFromTarget } from '../core/viewport.js';
import { createGltfLoader } from '../three/gltf.js';
import { createCalibrationTarget } from './spatial/calibrationTarget.js';
import { CAL_CAM_POS, CAL_CAM_TARGET, CAL_CENTER_Y, CAL_DIST } from './spatial/constants.js';
import { spatialMarkup } from './spatial/content.js';
import { bindControls } from './spatial/controls.js';
import { createDioramas } from './spatial/dioramas.js';
import { createDroneRig } from './spatial/droneRig.js';
import { createEnvironment } from './spatial/environment.js';
import { createFlight } from './spatial/flight.js';
import { createFlightHud } from './spatial/flightHud.js';
import { createHeadingMarker } from './spatial/headingMarker.js';
import { createModes } from './spatial/modes.js';
import { createMonitor } from './spatial/monitor.js';
import { createBloom } from './spatial/rendering.js';
import { createScanner } from './spatial/scanner.js';
import { createSceneTheme } from './spatial/theme.js';

/**
 * Project 02 — Real-Time Depth-Sensor Simulation & 3D Reconstruction. This file wires the modules
 * in ./spatial/ together and owns the route lifecycle.
 * Depth pass writes linear optical-axis depth D = −z_view into a FloatType target
 * (WebGL cannot read DEPTH_ATTACHMENT), flips rows bottom-to-top, and back-projects
 * into OpenGL camera space (−Z fwd, +Y up) then P_world = camera.matrixWorld · P_cam.
 */

let cleanup = [];

export default {
  id: 'spatial-imaging',
  requiresWebGL: true,
  title: 'Spatial Imaging',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    // Metric depth is written to and read back from a float target; lower precision would be wrong, not slower.
    if (!renderer.extensions.has('EXT_color_buffer_float')) {
      root.innerHTML = renderRouteErrorMarkup({
        title: 'Depth sensor needs float render targets',
        description: 'This GPU or browser cannot render to 32-bit float textures, so metric depth cannot be reconstructed here.',
        path: '/spatial-imaging',
      });
      return;
    }
    let alive = true;
    const isAlive = () => alive;
    cleanup.push(() => { alive = false; });
    root.innerHTML = spatialMarkup();
    const monitor = createMonitor(root);

    const { scene, envRT, hemi, key, floorGrid } = createEnvironment(renderer);
    cleanup.push(() => {
      scene.environment = null;
      envRT.dispose();
      disposeObject(scene);
    });
    const target = createCalibrationTarget(scene);
    const { calPlane, calBorder, calStand, calloutTex } = target;
    cleanup.push(() => calloutTex.dispose());
    const marker = createHeadingMarker(scene);
    const excluded = [calBorder, calStand, marker.object];
    const dioramas = createDioramas(scene, excluded);
    const rig = createDroneRig(scene);
    cleanup.push(() => dioramas.dispose(), () => rig.dispose());

    const state = {
      mode: 'cal',
      sector: 'fi',
      tilt: 0,
      alt: 1.5,
      calDist: CAL_DIST,
      wrongDepth: false,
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
    const compass = createWasdCompass({ vertical: true });
    compass.el.classList.add('wasd-compass--stacked');
    monitor.bottomLeft.insertBefore(compass.el, monitor.pip);
    const hud = createFlightHud({ root, state, rig });
    const scanner = createScanner({
      renderer, scene, rig, state, monitor, floorGrid, calPlane, excluded,
      occluders: dioramas.occluders, setCalibrationPose: hud.setCalibrationPose,
      setTargetLabel: target.setLabel,
    });
    cleanup.push(() => scanner.dispose());

    // Mount calibration validation (0° and 30° at stride = 1)
    scanner.calibrate(30);
    scanner.calibrate(0);
    scanner.renderMetrics();

    // ── camera & controls ──
    // Nothing comes closer than the 2.2 m orbit limit, and a farther near plane gives 5x finer depth.
    const initAspect = innerWidth / Math.max(innerHeight, 1);
    const initPull = responsiveCameraDistanceScale(initAspect);
    const camera = new THREE.PerspectiveCamera(50, initAspect, 0.5, 500);
    camera.position.set(...scaleCameraFromTarget(CAL_CAM_POS, CAL_CAM_TARGET, initPull));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAL_CAM_TARGET);
    controls.enableDamping = true;
    controls.minDistance = 2.2;
    controls.maxDistance = Math.round(14 * Math.min(initPull, 1.8));
    controls.maxPolarAngle = Math.PI * 0.55;
    const bloom = createBloom(renderer, scene, camera);
    const syncViewOffset = (w = innerWidth, h = innerHeight) => {
      if (!isCompactOrPortrait(w, h)) {
        applyHudViewOffset(camera, root, w, h);
        return;
      }
      const shell = root.querySelector('.hud-shell');
      const sheetOpen = w <= 900 && shell && !shell.classList.contains('is-collapsed');
      const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const top = sheetOpen || w <= 900
        ? headerBottom
        : (root.querySelector('.hud-toggle')?.getBoundingClientRect().bottom ?? headerBottom);
      const blRect = monitor.bottomLeft.getBoundingClientRect();
      const bottom = sheetOpen
        ? Math.round(h * 0.6)
        : (blRect.height > 0 ? blRect.top : h);
      // Diorama plinth sits below target.y; when the mobile sheet is open, keep cal centered in the upper band too.
      const bias = state.mode === 'scan' ? h * 0.045 : (sheetOpen ? h * 0.015 : -h * 0.035);
      const offsetY = Math.round(h * 0.5 - (top + bottom) * 0.5 + bias);
      setSmoothViewOffset(camera, w, h, 0, offsetY);
    };
    const setPipVisible = (visible) => {
      state.showPip = visible;
      monitor.pip.classList.toggle('is-hidden', !visible);
      root.querySelector('#si-pip-toggle')?.classList.toggle('on', visible);
      if (visible) scanner.redrawMonitor();
      syncViewOffset();
    };
    monitor.onLayoutChange = () => syncViewOffset();
    const modes = createModes({
      root, state, scene, camera, controls, floorGrid, calPlane, rig, scanner, dioramas,
      animBtn: monitor.animBtn, compass, hud, isAlive, setPipVisible, syncViewOffset,
    });
    cleanup.push(() => controls.dispose(), () => bloom.dispose(), () => modes.dispose());

    // Load drone.glb & 4-sector .glb dioramas from public/models/spatial/
    // Decoders live until unmount so that Retry can still decode.
    const { loader, draco } = createGltfLoader(loadingManager);
    cleanup.push(() => draco.dispose());
    const droneReady = rig.load(loader, {
      root,
      isAlive,
      onLoaded: () => {
        if (state.mode === 'cal') hud.setCalibrationPose();
        rig.applyGimbal(state);
      },
    });
    dioramas.loadAll({
      loader,
      root,
      isAlive,
      onLoaded: (meta) => {
        modes.syncSectorVisibility();
        if (!modes.isTransitioning && state.mode === 'scan' && state.sector === meta.id) scanner.scan();
      },
    });
    bindControls({ root, state, renderer, monitor, rig, scanner, modes, dioramas, hud, setPipVisible });

    const { keys, dispose: disposeKeys } = createHeldKeys({ skipInputs: true });
    const applyTheme = createSceneTheme({ scene, floorGrid, hemi, key, calPlane, calBorder, rig, scanner, dioramas, marker });
    applyTheme(getTheme());
    cleanup.push(disposeKeys, onThemeChange((theme) => { applyTheme(theme); modes.syncHologram(); }));

    await droneReady;
    if (!alive) return;

    sm.setView({
      scene,
      camera,
      resize: (w, h) => {
        syncViewOffset(w, h);
        modes.syncOrbitLimits();
        bloom.setSize(w, h);
        scanner.syncCloudAppearance();
      },
      render: () => {
        if (getTheme() === 'dark' && state.mode === 'scan') bloom.render();
        else renderer.render(scene, camera);
      },
      update: createFlight({ state, camera, controls, rig, keys, compass, dioramas, scanner, modes, hud, marker }),
    });
  },
  unmount() {
    // Newest first, so listeners and tweens stop before the scene they touch is disposed.
    for (const dispose of cleanup.reverse()) dispose();
    cleanup = [];
  },
};
