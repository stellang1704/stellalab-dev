import * as THREE from 'three';
import { disposeObject } from '../../core/SceneManager.js';
import { createFloorGrid } from '../../three/floorGrid.js';
import { createNoiseSurfaceMaps } from '../../three/surfaceMaps.js';
import { createGhostCovers } from './ghostCovers.js';
import { ARM_THEMES, createPbrMaterials, createStudioEnvScene } from './materials.js';

/** Studio scene: environment map, lights, floor grid, shared PBR materials and their theme colours. */
export function createEnvironment(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  scene.fog = new THREE.FogExp2(0x0b0d12, 0.03);
  // Furthest the camera can be from what it looks at (m); the fog is set so that it only just hazes that far.
  let reach = 8;
  let currentTheme = 'light';
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = createStudioEnvScene();
  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  disposeObject(envScene);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xc2d4f0, 0x242a38, 0.75);
  const key = new THREE.DirectionalLight(0xf6f8ff, 2.2);
  key.position.set(3.4, 5.8, 3.8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  // Tighter frustum around the workcell gives sharper texels; normalBias clears curved-drum self-shadow acne.
  key.shadow.camera.left = -2.4;
  key.shadow.camera.right = 2.4;
  key.shadow.camera.top = 2.4;
  key.shadow.camera.bottom = -2.4;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 14;
  key.shadow.bias = -0.00015;
  key.shadow.normalBias = 0.036;
  key.shadow.radius = 2.5;
  const fill = new THREE.DirectionalLight(0xeef3ff, 1.0);
  fill.position.set(-3.2, 2.4, 4.2);
  const rim = new THREE.DirectionalLight(0xc4d8ff, 2.0);
  rim.position.set(-3.8, 3.4, -3.6);
  const kicker = new THREE.DirectionalLight(0xe2e8f0, 1.0);
  kicker.position.set(3.2, 2.2, -3.4);
  scene.add(hemi, key, fill, rim, kicker);

  const floorGrid = createFloorGrid({
    size: 24, minorStep: 0.5, majorStep: 2, fadeFrom: 2.5, fadeTo: 10.5, minorColor: 0x283044, majorColor: 0x3a4560, opacity: 0.55,
  });
  floorGrid.position.y = -0.74;
  scene.add(floorGrid);

  // Soft multi-scale bead-blast noise, fine grain and light micro-scratches
  const metalMaps = createNoiseSurfaceMaps({
    seed: 1337, octaves: [[32, 0.22], [64, 0.16]], grain: 0.14, scratches: 220, scratchLength: [10, 26],
    roughness: [198, 32], normalStrength: 0.65, repeat: 6,
  });
  // `arm` and `breadboard` collect the loaded models' materials so that theme changes reach them.
  const mats = { ...createPbrMaterials(metalMaps), arm: new Set(), breadboard: new Set(), ghosts: createGhostCovers() };

  const applyTheme = (theme) => {
    currentTheme = theme;
    const dark = theme === 'dark';
    const bg = dark ? 0x0b0d12 : 0xf2f3f6;
    scene.background.setHex(bg);
    scene.fog.color.setHex(bg);
    // FogExp2 hides 1 - exp(-(density * distance)^2): about 7% at `reach` in the dark theme, 4% in the light one.
    scene.fog.density = (dark ? 0.27 : 0.2) / reach;
    scene.environmentIntensity = dark ? 1.05 : 1.0;
    floorGrid.material.uniforms.uColorMinor.value.setHex(dark ? 0x3a4766 : 0xc2c8d4);
    floorGrid.material.uniforms.uColorMajor.value.setHex(dark ? 0x6277a8 : 0x949eb0);
    floorGrid.material.uniforms.uOpacity.value = dark ? 0.72 : 0.65;
    hemi.intensity = dark ? 0.88 : 1.02;
    key.intensity = dark ? 1.7 : 1.75;
    fill.intensity = dark ? 0.95 : 1.05;
    rim.color.setHex(dark ? 0xc4d8ff : 0xeef4ff);
    rim.intensity = dark ? 1.85 : 1.15;
    kicker.intensity = dark ? 0.95 : 0.75;
    mats.shell.color.setHex(dark ? 0xcbd2dc : 0x242933);
    mats.shell.envMapIntensity = dark ? 1.15 : 1.0;
    mats.gear.color.setHex(dark ? 0x242933 : 0x3d4554);
    mats.chrome.color.setHex(dark ? 0xd8e0eb : 0xe2e8f0);
    mats.chrome.envMapIntensity = dark ? 1.05 : 0.95;
    mats.copper.color.setHex(dark ? 0xc46d3b : 0xd97d45);
    mats.table.color.setHex(dark ? 0x262e3c : 0x1b202a);
    mats.ghosts.setTheme(dark);
    // The studio environment lifts the textured tabletop far above its graphite colour.
    for (const material of mats.breadboard) material.color.setScalar(dark ? 0.26 : 0.62);
    for (const material of mats.arm) {
      const surface = ARM_THEMES[dark ? 'dark' : 'light'][material.name];
      if (!surface) continue;
      material.color.setRGB(...surface.color);
      material.metalness = surface.metalness;
      material.roughness = surface.roughness;
    }
  };

  /** Tells the fog how far out the camera can go. */
  const setReach = (distance) => {
    reach = distance;
    applyTheme(currentTheme);
  };

  return { scene, envRT, mats, applyTheme, setReach };
}
