import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset } from '../core/ui.js';
import { ARM_SPEC } from '../math/roboticArmFK.js';
import { createGltfLoader } from '../three/gltf.js';
import { createArm } from './robotic/arm.js';
import { buildOpticalBreadboard } from './robotic/breadboard.js';
import { REFERENCES, roboticMarkup } from './robotic/content.js';
import { roboticPaper } from './robotic/paper.js';
import { createEnvironment } from './robotic/environment.js';
import { clampOrbitToTable, frameWorkcell, zoomOutLimit } from './robotic/framing.js';
import { createInspector } from './robotic/inspector.js';
import { loadRobotModels } from './robotic/models.js';
import { createMotion } from './robotic/motion.js';
import { buildKinematicOverlays } from './robotic/overlays.js';
import { createPointerControls } from './robotic/pointer.js';
import { createStations } from './robotic/stations.js';
import { bindOverlayToggles } from './robotic/toggles.js';

/**
 * Project 03 — Articulated Industrial Robotic Arm & Kinematics Visualizer. This file wires the
 * modules in ./robotic/ together and owns the route lifecycle.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with a cutaway view, kinematic overlays, and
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

    const { scene, envRT, mats, applyTheme, setReach } = createEnvironment(renderer);
    cleanup.push(() => {
      scene.environment = null;
      envRT.dispose();
      disposeObject(scene);
    });
    applyTheme(getTheme());

    const { group: breadboard, replaceable: proceduralWorkcell } = buildOpticalBreadboard(mats);
    scene.add(breadboard);
    const arm = createArm(scene, mats);
    const stations = createStations(scene);
    const overlays = buildKinematicOverlays();
    cleanup.push(() => overlays.dispose());
    overlays.overlay.visible = false;

    const angles = ARM_SPEC.joints.map(() => 0);
    const inspector = createInspector({ root, angles, arm });
    cleanup.push(() => inspector.deselect());
    // A highlight is a copy of the themed material, so it is rebuilt after the materials change.
    cleanup.push(onThemeChange((theme) => {
      applyTheme(theme);
      inspector.retint();
    }));
    const motion = createMotion({ root, angles, arm, stations, overlays, inspector });
    cleanup.push(() => motion.dispose());
    bindOverlayToggles({ root, arm, overlays });
    // Measures a test pose on the live scene graph, then puts the arm back where it was.
    const measure = (pose) => {
      arm.setAngles(pose);
      const result = arm.measure(pose);
      arm.setAngles(angles);
      return result;
    };
    root.querySelector('.hud-shell').reportPaper = () => roboticPaper({ measure, references: REFERENCES, commit: __COMMIT__ });

    const view = {};
    const pointer = createPointerControls({ root, renderer, view, arm, stations, motion, inspector });
    cleanup.push(() => pointer.dispose());
    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 0.45;
    // The window area the arm is framed in: below the header and, on wide screens, beside the panel.
    const limitZoom = () => {
      controls.maxDistance = zoomOutLimit(camera, controls.target, freeArea());
      setReach(controls.maxDistance);
    };
    const freeArea = () => {
      const panel = root.querySelector('.panel.case')?.getBoundingClientRect();
      const wide = innerWidth > innerHeight;
      return {
        width: innerWidth,
        height: innerHeight,
        left: 0,
        right: wide && panel?.width ? panel.left : innerWidth,
        top: document.querySelector('header')?.getBoundingClientRect().bottom ?? 0,
        // Lift the framing box on portrait screens so the arm + table sit visually centered instead of hugging the bottom edge.
        bottom: wide ? innerHeight : Math.round(innerHeight * 0.84),
      };
    };
    Object.assign(view, { camera, controls });
    cleanup.push(() => controls.dispose());

    // Decoders live until unmount so that Retry can still decode.
    const { loader, draco } = createGltfLoader(loadingManager);
    cleanup.push(() => draco.dispose());
    const modelsReady = loadRobotModels({
      root, scene, arm, proceduralWorkcell, mats, loader, isAlive,
      anisotropy: renderer.capabilities.getMaxAnisotropy(),
      onWorkcellLoaded: (workcell) => {
        stations.onWorkcellLoaded(workcell);
        applyTheme(getTheme());
      },
      onArmLoaded: () => {
        inspector.clear();
        applyTheme(getTheme());
        motion.update(false);
      },
    });

    motion.update(false);
    sm.setView({
      scene,
      camera,
      update: () => {
        clampOrbitToTable(camera, controls, MIN_CAMERA_Y);
        controls.update();
      },
      resize: (w, h) => {
        applyHudViewOffset(camera, root, w, h);
        limitZoom();
      },
      render: (r) => overlays.render(r, scene, camera, arm.rootNode),
    });
    // After setView, which sets the aspect and the panel offset that the framing measures against.
    frameWorkcell(camera, controls, freeArea());
    limitZoom();
    clampOrbitToTable(camera, controls, MIN_CAMERA_Y);

    await modelsReady;
    if (alive) motion.update();
  },
  unmount() {
    // Newest first, so listeners and tweens stop before the scene they touch is disposed.
    for (const dispose of cleanup.reverse()) dispose();
    cleanup = [];
  },
};
