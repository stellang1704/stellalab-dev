import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadGlbWithRetry } from '../../core/assets.js';
import { disposeObject } from '../../core/SceneManager.js';
import { applyHudViewOffset } from '../../core/ui.js';
import { createGltfLoader } from '../../three/gltf.js';

const GLB_URL = '/models/spectrum/still_life.glb';
const CHART = 'Mat_ColorChecker';
const CELL = 32; // atlas pixels per patch: 6 x 4 patches, row 0 = patch 0 (glTF UVs start at the top)

/** Heat colour for a dE00 value on five evenly spaced stops: dark purple at 0 to yellow at 10 and up (the legend uses the same ramp). */
const HEAT = [[12, 8, 40], [90, 20, 130], [230, 80, 60], [250, 160, 40], [250, 240, 80]];
export function heatColour(de) {
  const k = Math.min(Math.max(de / 10, 0), 1) * (HEAT.length - 1);
  const i = Math.min(Math.floor(k), HEAT.length - 2);
  return HEAT[i].map((v, j) => v + (HEAT[i + 1][j] - v) * (k - i));
}

function atlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 6 * CELL;
  canvas.height = 4 * CELL;
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return { canvas, texture };
}

/**
 * Loads the still life and renders it in two halves: each half has its own colour set (materials and chart patches).
 * Colours are display sRGB 0-255; the lights are white, so they only shape the form, the colour comes from the model.
 */
export async function createStillLife({ root, renderer, loadingManager, isAlive }) {
  const { loader, draco } = createGltfLoader(loadingManager);
  const gltf = await loadGlbWithRetry(loader, GLB_URL, { isAlive });
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  scene.background = new THREE.Color(0x15161a);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.3;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-0.45, 1.0, 0.7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -0.7, right: 0.7, top: 0.7, bottom: -0.7, near: 0.1, far: 3 });
  key.shadow.bias = -0.0004;
  scene.add(key);

  const materials = new Map();
  const albedos = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = !o.name.startsWith('Room_');
    o.receiveShadow = true;
    const m = o.material;
    if (!materials.has(m.name)) {
      materials.set(m.name, m);
      albedos[m.name] = [m.color.r, m.color.g, m.color.b]; // linear sRGB, as stored by the GLB
    }
  });
  const chartMaterial = materials.get(CHART);
  const sides = { left: atlas(), right: atlas() };
  let painted = { left: null, right: null };

  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 20);
  camera.position.set(0, 0.72, 1.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.12, -0.02);
  controls.enableDamping = true;
  Object.assign(controls, { minDistance: 0.45, maxDistance: 2.6, minPolarAngle: 0.25, maxPolarAngle: 1.5, minAzimuthAngle: -0.9, maxAzimuthAngle: 0.9 });

  const labels = ['Cloth_Metamer_A', 'Cloth_Metamer_B'].map((name) => ({
    object: gltf.scene.getObjectByName(name),
    el: root.querySelector(name.endsWith('A') ? '#sp-cloth-a' : '#sp-cloth-b'),
  }));
  const tmp = new THREE.Vector3();
  const size = new THREE.Vector2();

  const setColour = (m, c) => m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);

  function drawAtlas(side, patches) {
    const g = sides[side].canvas.getContext('2d');
    g.fillStyle = '#050505';
    g.fillRect(0, 0, 6 * CELL, 4 * CELL);
    patches.forEach((c, i) => {
      g.fillStyle = `rgb(${c.map(Math.round).join(',')})`;
      g.fillRect((i % 6) * CELL + 2, Math.floor(i / 6) * CELL + 2, CELL - 4, CELL - 4);
    });
    sides[side].texture.needsUpdate = true;
  }

  const paint = (side) => {
    for (const [name, c] of Object.entries(painted[side].materials)) setColour(materials.get(name), c);
    if (chartMaterial) chartMaterial.map = sides[side].texture;
  };

  return {
    scene,
    camera,
    controls,
    albedos,
    /** left/right: { materials: { name: [r, g, b] }, patches: [[r, g, b] x 24] } */
    setSides(left, right) {
      painted = { left, right };
      drawAtlas('left', left.patches);
      drawAtlas('right', right.patches);
    },
    update() {
      controls.update();
      const { width, height } = renderer.domElement.getBoundingClientRect();
      for (const { object, el } of labels) {
        if (!object || !el) continue;
        object.getWorldPosition(tmp).project(camera);
        el.style.transform = `translate(${((tmp.x + 1) / 2) * width}px, ${((1 - tmp.y) / 2) * height}px) translate(-50%, 12px)`;
      }
    },
    resize(w, h) {
      // Keep the whole table in frame on portrait screens by widening the vertical field of view.
      camera.fov = Math.min(85, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(20)) / Math.min(w / h, 1))));
      camera.updateProjectionMatrix();
      applyHudViewOffset(camera, root, w, h);
    },
    /** splitPx: CSS pixel x of the split bar. */
    render(r, splitPx) {
      if (!painted.left) return;
      r.getSize(size);
      const x = Math.min(Math.max(splitPx, 0), size.x);
      r.setScissorTest(true);
      for (const [side, from, width] of [['left', 0, x], ['right', x, size.x - x]]) {
        if (width <= 0) continue;
        paint(side);
        r.setScissor(from, 0, width, size.y);
        r.render(scene, camera);
      }
      r.setScissorTest(false);
    },
    dispose() {
      controls.dispose();
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      for (const { texture } of Object.values(sides)) texture.dispose();
      disposeObject(scene);
      draco.dispose();
    },
  };
}
