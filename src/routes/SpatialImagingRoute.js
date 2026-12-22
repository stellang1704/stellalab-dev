import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { createHeldKeys } from '../core/heldKeys.js';
import { renderRouteErrorMarkup } from '../core/notFoundView.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset, createWasdCompass, isCompactOrPortrait } from '../core/ui.js';
import { hudFreeAspect, responsiveCameraDistanceScale, scaleCameraFromTarget } from '../core/viewport.js';
import { createGltfLoader } from '../three/gltf.js';
import { createCalibrationTarget } from './spatial/calibrationTarget.js';
import { CAL_CAM_POS, CAL_CAM_TARGET, CAL_CENTER_Y, CAL_DIST } from './spatial/constants.js';
import { REFERENCES, spatialMarkup } from './spatial/content.js';
import { spatialPaper } from './spatial/paper.js';
import { bindControls } from './spatial/controls.js';
import { createDioramas } from './spatial/dioramas.js';
import { createDroneRig } from './spatial/droneRig.js';
import { createEnvironment } from './spatial/environment.js';
import { createFlight } from './spatial/flight.js';
import { createHeadingMarker } from './spatial/headingMarker.js';
import { createMonitor } from './spatial/monitor.js';
import { createBloom } from './spatial/rendering.js';
import { createScanner } from './spatial/scanner.js';
import { createSpatialSession, createSpatialState } from './spatial/session.js';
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

    const state = createSpatialState();
    const compass = createWasdCompass({ vertical: true });
    compass.el.classList.add('wasd-compass--stacked');
    monitor.bottomLeft.insertBefore(compass.el, monitor.pip);
    let session = null;
    const scanner = createScanner({
      renderer, scene, rig, state, monitor, floorGrid, calPlane, excluded,
      occluders: dioramas.occluders, setCalibrationPose: () => session?.setCalibrationPose(),
      setTargetLabel: target.setLabel,
    });
    cleanup.push(() => scanner.dispose());

    // ── camera & controls ──
    // Orbit distance is measured from the target, so the camera can still end up beside the drone. The near
    // plane therefore follows the distance to the drone: close up it shrinks to 3 cm so nothing is cut, and
    // anywhere else it stays at 0.5 m, which keeps the depth buffer five times finer for the dioramas.
    const NEAR_FAR_AWAY = 0.5;
    const NEAR_CLOSEST = 0.03;
    const initAspect = innerWidth / Math.max(innerHeight, 1);
    const initPull = responsiveCameraDistanceScale(hudFreeAspect(innerWidth, innerHeight));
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
      const topObstacleBottom = sheetOpen || w <= 900
        ? headerBottom
        : (root.querySelector('.hud-toggle')?.getBoundingClientRect().bottom ?? headerBottom);
      const blRect = monitor.bottomLeft.getBoundingClientRect();
      const bottomObstacleTop = blRect.height > 0 ? blRect.top : h;
      const biasY = state.mode === 'scan' ? h * 0.045 : (sheetOpen ? h * 0.015 : -h * 0.035);
      applyHudViewOffset(camera, root, w, h, { topObstacleBottom, bottomObstacleTop, biasY });
    };
    monitor.onLayoutChange = () => syncViewOffset();
    session = createSpatialSession({
      root, state, scene, camera, controls, floorGrid, calPlane, rig, scanner, dioramas,
      monitor, compass, isAlive, syncViewOffset,
    });
    cleanup.push(() => controls.dispose(), () => bloom.dispose(), () => session.dispose());

    // Mount calibration validation (0° and 30° at stride = 1)
    scanner.calibrate(30);
    scanner.calibrate(0);
    scanner.renderMetrics();
    root.querySelector('.hud-shell').reportPaper = () => spatialPaper({ live: [state.calib[0], state.calib[30]], references: REFERENCES, commit: __COMMIT__ });

    // Load drone.glb & 4-sector .glb dioramas from public/models/spatial/
    // Decoders live until unmount so that Retry can still decode.
    const { loader, draco } = createGltfLoader(loadingManager);
    cleanup.push(() => draco.dispose());
    const droneReady = rig.load(loader, {
      root,
      isAlive,
      onLoaded: () => {
        if (state.mode === 'cal') session.setCalibrationPose();
        rig.applyGimbal(state);
      },
    });
    dioramas.loadAll({
      loader,
      root,
      isAlive,
      onLoaded: (meta) => {
        session.syncSectorVisibility();
        if (!session.isTransitioning && state.mode === 'scan' && state.sector === meta.id) scanner.scan();
      },
    });
    bindControls({ root, state, renderer, monitor, scanner, session });

    const { keys, dispose: disposeKeys } = createHeldKeys({ skipInputs: true });
    const applyTheme = createSceneTheme({ scene, floorGrid, hemi, key, calPlane, calBorder, rig, scanner, dioramas, marker });
    applyTheme(getTheme());
    cleanup.push(disposeKeys, onThemeChange((theme) => { applyTheme(theme); session.syncHologram(); }));

    await droneReady;
    if (!alive) return;

    let warmedScan = false;
    sm.setView({
      scene,
      camera,
      resize: (w, h) => {
        syncViewOffset(w, h);
        session.syncOrbitLimits();
        bloom.setSize(w, h);
        scanner.syncCloudAppearance();
      },
      render: () => {
        const near = THREE.MathUtils.clamp(camera.position.distanceTo(rig.drone.position) * 0.12, NEAR_CLOSEST, NEAR_FAR_AWAY);
        if (Math.abs(near - camera.near) > camera.near * 0.02) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
        // The hologram's glass materials only exist on screen in scan mode: build their dark variants then.
        if (state.mode === 'scan' && !warmedScan) {
          warmedScan = true;
          bloom.precompile().catch(() => {});
        }
        if (getTheme() === 'dark' && state.mode === 'scan') bloom.render();
        else renderer.render(scene, camera);
      },
      update: createFlight({ state, camera, controls, rig, keys, compass, dioramas, scanner, modes: session, hud: session, marker }),
    });
    // The dark theme's bloom shaders compile in the background now, not at the first switch to it.
    const warmUp = setTimeout(() => bloom.precompile().catch(() => {}), 1200);
    cleanup.push(() => clearTimeout(warmUp));
  },
  unmount() {
    // Newest first, so listeners and tweens stop before the scene they touch is disposed.
    for (const dispose of cleanup.reverse()) dispose();
    cleanup = [];
  },
};
