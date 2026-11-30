import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { createGltfLoader } from '../three/gltf.js';
import { applyHudViewOffset } from '../core/ui.js';
import { MACRO } from './lightspace/constants.js';
import { lightspaceMarkup } from './lightspace/content.js';
import { buildCityFallback, buildPenthouse, createLightmaps } from './lightspace/geometry.js';
import { createLighting } from './lightspace/lighting.js';
import { createMetrics } from './lightspace/metrics.js';
import { loadModels } from './lightspace/models.js';
import { runPointLightTest } from './lightspace/radiometry.js';
import { createSurfaces } from './lightspace/surfaces.js';
import { createTour } from './lightspace/tour.js';
import { createXr } from './lightspace/xr.js';

/**
 * Project 01 — Hybrid Architectural Lighting (scaffold). This file wires the modules in
 * ./lightspace/ together and owns the route lifecycle.
 * Static GI: lightmaps on uv1 (procedural placeholders until the Cycles bakes land).
 * Dynamic: one DirectionalLight (PCFShadowMap) + low HemisphereLight delta-fill.
 * aoMap is ALWAYS null. Heatmap = per-material clay override that keeps lightMap.
 */

let cleanup = [];

export default {
  id: 'lightspace',
  requiresWebGL: true,
  title: 'Lightspace',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    let alive = true;
    const isAlive = () => alive;
    cleanup.push(() => { alive = false; });
    root.innerHTML = lightspaceMarkup();

    const lightmaps = createLightmaps(renderer);
    cleanup.push(() => Object.values(lightmaps).forEach((t) => t.dispose()));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fb6cc);
    scene.fog = new THREE.FogExp2(0x9fb6cc, 0.012);
    cleanup.push(() => disposeObject(scene));
    const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 200);
    camera.position.set(...MACRO.pos);
    const cameraRig = new THREE.Group();
    cameraRig.add(camera);
    scene.add(cameraRig);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...MACRO.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    cleanup.push(() => controls.dispose());

    const prevLocalClipping = renderer.localClippingEnabled;
    renderer.localClippingEnabled = true;
    cleanup.push(() => { renderer.localClippingEnabled = prevLocalClipping; });

    const fallback = buildPenthouse(lightmaps);
    fallback.group.visible = false;
    const city = buildCityFallback();
    scene.add(fallback.group, city);
    const surfaces = createSurfaces(lightmaps, fallback.ceiling);
    cleanup.push(() => surfaces.dispose());

    // Decoders live until unmount so that Retry can still decode.
    const { loader, draco } = createGltfLoader(loadingManager);
    cleanup.push(() => draco.dispose());
    // Re-applies scenario, heatmap, ceiling and section cut; assigned once those controls exist.
    let refreshViewState = () => {};
    await loadModels({ loader, scene, root, fallback, city, surfaces, isAlive, onPenthouseChanged: () => refreshViewState() });
    if (!alive) return;

    const state = { scenario: 'daylight', az: 135, el: 45, heat: false, view: 'dollhouse', navMode: 'dollhouse', floor: 'all' };
    // Validation runs once on mount, on the shared renderer, before the first frame of this view
    const test = runPointLightTest(renderer);
    const publish = createMetrics({ renderer, root, state, surfaces, test });
    const lighting = createLighting({ scene, root, state, surfaces, publish });
    const tour = createTour({ scene, camera, controls, renderer, root, state, surfaces });
    cleanup.push(() => lighting.dispose(), () => tour.dispose());

    const heatButton = root.querySelector('#ls-heat');
    const setHeat = (on) => {
      state.heat = on;
      surfaces.showHeatmap(on);
      heatButton.classList.toggle('on', on);
      publish();
    };
    heatButton.addEventListener('click', () => setHeat(!state.heat));
    refreshViewState = () => {
      surfaces.applyLightmap(state.scenario);
      setHeat(state.heat);
      surfaces.ceiling.visible = state.navMode !== 'dollhouse';
      tour.applyFloorCut();
    };

    lighting.setScenario('daylight', false);
    surfaces.ceiling.visible = false;

    const xr = createXr({ renderer, camera, cameraRig, controls, root, state, surfaces, isAlive });
    cleanup.push(() => xr.dispose());

    sm.setView({
      scene,
      camera,
      resize: (w, h) => { if (!renderer.xr.isPresenting) applyHudViewOffset(camera, root, w, h); },
      update: (dt) => {
        if (!renderer.xr.isPresenting) tour.update(dt);
      },
    });
  },
  unmount() {
    // Newest first, so listeners and tweens stop before the scene they touch is disposed.
    for (const dispose of cleanup.reverse()) dispose();
    cleanup = [];
  },
};
