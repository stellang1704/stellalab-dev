import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset } from '../core/ui.js';
import { ARM_SPEC } from '../math/roboticArmFK.js';
import { createGltfLoader } from '../three/gltf.js';
import { createArm } from './robotic/arm.js';
import { buildOpticalBreadboard } from './robotic/breadboard.js';
import { roboticMarkup } from './robotic/content.js';
import { createEnvironment } from './robotic/environment.js';
import { createInspector } from './robotic/inspector.js';
import { loadRobotModels } from './robotic/models.js';
import { createMotion } from './robotic/motion.js';
import { buildKinematicOverlays } from './robotic/overlays.js';
import { createPointerControls } from './robotic/pointer.js';
import { createReadout } from './robotic/readout.js';
import { createStations } from './robotic/stations.js';
import { bindOverlayToggles } from './robotic/toggles.js';

/**
 * Project 03 — Articulated Industrial Robotic Arm & Kinematics Visualizer. This file wires the
 * modules in ./robotic/ together and owns the route lifecycle.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with an X-ray ghost-shell view, kinematic overlays, and
 * real lever-arm telemetry.
 */

const MIN_CAMERA_Y = 0.08; // keeps the camera above the y = 0 optical breadboard surface

let cleanup = [];

export default {
  id: 'robotic-arm',
  requiresWebGL: true,
  title: 'Robotic Arm',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    let alive = true;
    const isAlive = () => alive;
    cleanup.push(() => { alive = false; });
    root.innerHTML = roboticMarkup();

    const { scene, envRT, mats, applyTheme } = createEnvironment(renderer);
    cleanup.push(() => {
      scene.environment = null;
      envRT.dispose();
      disposeObject(scene);
    });
    applyTheme(getTheme());
    cleanup.push(onThemeChange(applyTheme));

    const { group: breadboard, replaceable: proceduralWorkcell } = buildOpticalBreadboard(mats);
    scene.add(breadboard);
    const arm = createArm(scene, mats);
    const stations = createStations(scene);
    const overlays = buildKinematicOverlays(scene);
    overlays.overlay.visible = false;

    const angles = ARM_SPEC.joints.map(() => 0);
    const inspector = createInspector({ root, angles });
    cleanup.push(() => inspector.deselect());
    const update = createReadout({ arm, angles, overlays, inspector });
    const motion = createMotion({ root, angles, arm, stations, overlays, update });
    cleanup.push(() => motion.dispose());
    const applyXray = bindOverlayToggles({ root, rootNode: arm.rootNode, overlays });

    const view = {};
    const pointer = createPointerControls({ root, renderer, view, angles, arm, stations, motion, inspector });
    cleanup.push(() => pointer.dispose());
    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
    const portrait = innerHeight > innerWidth;
    camera.position.set(portrait ? 3.7 : 3.1, portrait ? 2.65 : 2.35, portrait ? 4.05 : 3.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.05, 0);
    controls.enableDamping = true;
    controls.minDistance = 0.45;
    controls.maxDistance = 12;
    Object.assign(view, { camera, controls });
    cleanup.push(() => controls.dispose());
    const clampOrbitToTable = () => {
      if (controls.target.y < MIN_CAMERA_Y) controls.target.y = MIN_CAMERA_Y;
      const dist = Math.max(camera.position.distanceTo(controls.target), 1e-4);
      controls.maxPolarAngle = Math.acos(THREE.MathUtils.clamp((MIN_CAMERA_Y - controls.target.y) / dist, -1, 1));
    };
    clampOrbitToTable();

    // Decoders live until unmount so that Retry can still decode.
    const { loader, draco } = createGltfLoader(loadingManager);
    cleanup.push(() => draco.dispose());
    const modelsReady = loadRobotModels({
      root, scene, arm, proceduralWorkcell, mats, loader, isAlive,
      onWorkcellLoaded: stations.onWorkcellLoaded,
      onArmLoaded: () => {
        inspector.deselect();
        applyXray();
        update(false);
      },
    });

    update(false);
    sm.setView({
      scene,
      camera,
      update: () => {
        clampOrbitToTable();
        controls.update();
      },
      resize: (w, h) => {
        inspector.resize(w, h);
        applyHudViewOffset(camera, root, w, h);
      },
    });

    await modelsReady;
    if (alive) update();
  },
  unmount() {
    // Newest first, so listeners and tweens stop before the scene they touch is disposed.
    for (const dispose of cleanup.reverse()) dispose();
    cleanup = [];
  },
};
