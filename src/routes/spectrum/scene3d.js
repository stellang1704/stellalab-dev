import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { loadGlbWithRetry } from '../../core/assets.js';
import { disposeObject } from '../../core/SceneManager.js';
import { applyHudViewOffset } from '../../core/ui.js';
import { createGltfLoader } from '../../three/gltf.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createFur, createShaft } from './fx.js';

const GLB_URL = '/models/spectrum/still_life.glb';
const CHART = 'Mat_ColorChecker';
const CELL = 32; // atlas pixels per patch: 6 x 4 patches, row 0 = patch 0 (glTF UVs start at the top)
const MARGIN = 12; // black border around the patches, as in the Blender atlas
const HERO = 'Cam_Hero';
const FOCUS = 3.4; // metres from the camera to the armchairs (the focus distance of the render)
const WINDOW_WHITE = 6; // the window glass is emission 6 in the render
const SUN = 9; // Blender sun 50 W/m2, the area light 30 W and the lamp 10 W, scaled to three.js units and tuned by eye against the render
const AREA = 6;
const LAMP = 0.8;
const ENV = 0.6;
const METAL_AO = 0.55;
const METAL_ROUGH = 0.45; // a sharp mirror finish looks pasted on; satin metal sits in the room
const METAL_ENV = 1.2; // metal reflects the room only: Blender world light is stronger than the baked environment
const SHAFT = 0.01;
// Look tuning on top of the spectral colours, applied to both halves alike: [saturation, gain] per material name.
const RUG_CREAM = { colour: [244, 232, 205], mix: 0.55, gain: 1.18 }; // the rug leans cream; both halves get the same shift
const TUNE = { Mat_Parquet: [0.9, 0.95], Mat_Veneer: [1, 1.2], Mat_VeneerVertical: [1, 1.2] };
const AO_URL = '/models/spectrum/ao/'; // baked in Blender (tools/blender/bake_spectrum_ao.py): one grey map per mesh on the second UV set, listed in index.json
const AO_INTENSITY = 1.0;
const WALL_AO = /^Room_(Wall|Ceiling)/;
const MAX_ZOOM = 1.3; // farthest camera distance, in focus distances
const ORBIT_LEFT = 0.08; // radians the camera may swing to the left and to the right of the render's view
const ORBIT_RIGHT = 0.75;

/** Heat colour for a dE00 value on five evenly spaced stops: dark purple at 0 to yellow at 10 and up (the legend uses the same ramp). */
const HEAT = [[12, 8, 40], [90, 20, 130], [230, 80, 60], [250, 160, 40], [250, 240, 80]];
export function heatColour(de) {
  const k = Math.min(Math.max(de / 10, 0), 1) * (HEAT.length - 1);
  const i = Math.min(Math.floor(k), HEAT.length - 2);
  return HEAT[i].map((v, j) => v + (HEAT[i + 1][j] - v) * (k - i));
}

/** Average colour (linear) of a texture: the rug fur has no texture, so it takes the colour of the scan. */
function meanColour(texture) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const g = canvas.getContext('2d');
  g.drawImage(texture.image, 0, 0, 8, 8);
  const px = g.getImageData(0, 0, 8, 8).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k += 1) sum[k] += px[i + k] / 255;
  return new THREE.Color().setRGB(sum[0] / 64, sum[1] / 64, sum[2] / 64, THREE.SRGBColorSpace);
}

function atlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 6 * CELL + 2 * MARGIN;
  canvas.height = 4 * CELL + 2 * MARGIN;
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return { canvas, texture };
}

/**
 * The look of the render's compositor on the displayed picture: its combined RGB curve (black point 0.06, a slightly lower mid-tone),
 * the warm lifted shadows of the bloom haze, a touch less saturation and the vignette (strength 0.18).
 */
/**
 * Tone curve per channel, fitted by matching the percentiles (2, 25, 50, 75, 98) of the RGB half of the web picture to a Cycles render of the
 * same view: the render keeps its highlights lower and neutral and its mid-tones pinker. Points are [web value, render value] in display sRGB.
 */
const CURVE = {
  r: [[0, 0], [0.161, 0.157], [0.573, 0.616], [0.698, 0.753], [0.843, 0.824], [0.953, 0.89], [1, 0.92]],
  g: [[0, 0], [0.129, 0.114], [0.494, 0.498], [0.616, 0.659], [0.765, 0.769], [0.886, 0.875], [1, 0.93]],
  b: [[0, 0], [0.102, 0.098], [0.427, 0.416], [0.576, 0.635], [0.706, 0.725], [0.827, 0.871], [1, 0.95]],
};
const glslCurve = (name, pts) => [
  `float ${name}(float v) {`,
  ...pts.slice(1).map(([x, y], i) => `  if (v < ${x.toFixed(3)}) return mix(${pts[i][1].toFixed(3)}, ${y.toFixed(3)}, (v - ${pts[i][0].toFixed(3)}) / ${(x - pts[i][0]).toFixed(3)});`),
  `  return ${pts[pts.length - 1][1].toFixed(3)};`,
  '}',
].join('\n');

const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    ${glslCurve('curveR', CURVE.r)}
    ${glslCurve('curveG', CURVE.g)}
    ${glslCurve('curveB', CURVE.b)}
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c *= vec3(1.14, 1.15, 1.17); // the render is about 15% brighter than the raw web picture, its walls a little less saturated (measured on the wall, floor and rug)
      c += (1.0 - c) * 0.075 * vec3(1.0, 0.8, 0.74);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 0.93);
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.8);
      c *= 1.0 - 0.2 * smoothstep(0.3, 0.9, length(d));
      c = clamp(vec3(curveR(c.r), curveG(c.g), curveB(c.b)), 0.0, 1.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/**
 * Contact darkening: the baked AO map only dims indirect light in three.js, which is too little on a floor lit by the sun and the window,
 * so it also dims the direct light (mostly where the AO is strong, i.e. in the creases and under objects).
 */
function contactAo(material, strength = 0.6) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
      #ifdef USE_AOMAP
      {
        float contact = mix(1.0, ambientOcclusion, ${strength.toFixed(2)});
        reflectedLight.directDiffuse *= contact;
        reflectedLight.directSpecular *= contact;
      }
      #endif`);
  };
  material.customProgramCacheKey = () => `contact-ao-${strength}`;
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
  scene.background = new THREE.Color(0xe9e4da);

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const aoLoader = new THREE.TextureLoader(loadingManager);
  const aoNames = await fetch(`${AO_URL}index.json`).then((r) => r.json()).catch(() => []);
  const aoMaps = Object.fromEntries(await Promise.all(aoNames.map(async (name) => {
    const texture = await aoLoader.loadAsync(`${AO_URL}${name}.jpg`).catch(() => null);
    if (texture) { // glTF UVs start at the top and so does the file; the AO set is TEXCOORD_1
      texture.flipY = false;
      texture.channel = 1;
      texture.anisotropy = 2;
    }
    return [name, texture];
  })));
  const materials = new Map(); // name -> first material, for the albedo
  const instances = new Map(); // name -> every material of that name (an object with baked AO gets its own copy)
  const albedos = {};
  let rugMaterial = null;
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(WINDOW_WHITE) });
  const bakedName = (o) => { for (let n = o; n; n = n.parent) if (aoMaps[n.name]) return n.name; return null; };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'Mat_WindowGlass') { // the view out of the window is a light of its own, as in the render
      o.material = glass;
      return;
    }
    o.castShadow = true;
    o.receiveShadow = true;
    let m = o.material;
    if (m.transmission > 0) { // transmission needs a second render of the room per frame: tinted alpha is the cheap glass
      m = m.clone();
      Object.assign(m, { transmission: 0, thickness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 3, side: THREE.DoubleSide, roughness: 0.02 });
      o.material = m;
      o.castShadow = false;
      o.renderOrder = 1;
    }
    const baked = bakedName(o);
    if (baked && aoMaps[baked] && o.geometry.attributes.uv1) {
      m = m.clone();
      m.aoMap = aoMaps[baked];
      m.aoMapIntensity = m.metalness > 0.5 ? METAL_AO : AO_INTENSITY; // metal only reflects the room: full AO would turn the thin lamp pole brown
      contactAo(m, WALL_AO.test(baked) ? 1 : 0.6); // bright walls hide a weak crease: the full baked value dims their direct light
      o.material = m;
    }
    if (o.name === 'Room_Rug') { rugMaterial = m; if (m.map) m.color.multiply(meanColour(m.map)); m.map = null; m.normalMap = null; m.roughnessMap = null; m.needsUpdate = true; } // the fur covers it: no scan pattern at the rim
    for (const map of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (map) map.anisotropy = anisotropy;
    if (!instances.has(m.name)) instances.set(m.name, []);
    instances.get(m.name).push(m);
    if (!materials.has(m.name)) {
      materials.set(m.name, m);
      albedos[m.name] = [m.color.r, m.color.g, m.color.b]; // linear sRGB, as stored by the GLB
    }
  });

  // Lighting copied from the Blender scene (Z-up to Y-up): a sun and an area light outside the window, a lamp point inside; all white, since the colour of the light is the chosen source's.
  RectAreaLightUniformsLib.init();
  const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);
  const white = new THREE.Color(1, 1, 1);
  const sun = new THREE.DirectionalLight(white, SUN * 0.771); // white lights at the luminance of the warm ones they replace: the colour of the light comes from the chosen source
  const sunDir = toThree([-0.933, 0.253, -0.255]).normalize();
  sun.target.position.set(0, 0.6, 0);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, -10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  const area = new THREE.RectAreaLight(white, AREA * 0.81, 2.71, 2.39);
  area.position.copy(toThree([3.858, -1.127, 1.689]));
  area.lookAt(area.position.clone().add(toThree([-0.616, 0.704, -0.353])));
  const lamp = new THREE.PointLight(white, LAMP * 0.728, 0, 2);
  lamp.position.copy(toThree([-0.284, 0.728, 0.821]));
  scene.add(sun, sun.target, area, lamp);
  const previousShadowType = renderer.shadowMap.type;
  renderer.shadowMap.type = THREE.PCFShadowMap; // VSM streaks where the sun grazes the back wall (three 0.186 softens PCF itself)
  renderer.shadowMap.autoUpdate = false; // nothing moves: one shadow render instead of one per frame and per half of the split view
  renderer.shadowMap.needsUpdate = true;

  // Bounce light and reflections: render the room itself once from its middle, so the surfaces see the bright window and the coloured walls.
  const pmrem = new THREE.PMREMGenerator(renderer);
  glass.color.setScalar(WINDOW_WHITE); // white light enters, so the bounce light is white
  const env = pmrem.fromScene(scene, 0.02, 0.05, 20, { size: 256, position: new THREE.Vector3(0, 1.1, -0.5) });
  scene.environment = env.texture;
  scene.environmentIntensity = ENV;
  // Metal only shows its reflections: a per-material envMap (envMapIntensity is ignored without one) lifts brass and bronze to what Blender shows.
  for (const list of instances.values()) for (const m of list) {
    if (m.metalness > 0.5) m.roughness = Math.max(m.roughness, METAL_ROUGH);
    if (m.metalness > 0.5 || m.transparent) { m.envMap = env.texture; m.envMapIntensity = m.transparent ? 1.5 : METAL_ENV; m.needsUpdate = true; }
  }

  const lampShade = gltf.scene.getObjectByName('LampFabric')?.material;
  if (lampShade) { // the render's shade glows from the bulb inside: glow through the albedo map so the weave stays visible
    lampShade.emissive.setRGB(1, 1, 1, THREE.LinearSRGBColorSpace); // the bulb is white: the shade's own colour does the tinting
    lampShade.emissiveMap = lampShade.map;
    lampShade.emissiveIntensity = 0.5;
    lampShade.needsUpdate = true;
  }

  // Sun shaft through the window (not in the Blender render), the rug fur.
  const toWorld = (x, y, z) => new THREE.Vector3(x, z, -y);
  const opening = [toWorld(2.45, -1.93, 0.07), toWorld(2.45, 1.07, 0.07), toWorld(2.45, 1.07, 2.35), toWorld(2.45, -1.93, 2.35)];
  const beam = { corners: opening, direction: sunDir, length: 5.5 };
  const shaft = createShaft({ ...beam, strength: SHAFT });
  scene.add(shaft);
  const rug = gltf.scene.getObjectByName('Room_Rug');
  const fur = rug ? createFur({ rug, aoMap: aoMaps.Room_Rug, aoIntensity: AO_INTENSITY, anisotropy }) : null;
  if (fur) scene.add(fur.group);

  const chartMaterial = materials.get(CHART);
  if (chartMaterial) { chartMaterial.roughness = 1; chartMaterial.metalness = 0; chartMaterial.needsUpdate = true; } // a matte print: no sheen veiling the patches
  const sides = { left: atlas(), right: atlas() };
  let painted = { left: null, right: null };

  // The camera of the render: Cam_Hero is exported from Camera.001 with its lens and sensor.
  const node = gltf.scene.getObjectByName(HERO); // the glTF loader turns a camera node into the camera itself
  const hero = node?.isCamera ? node : node?.children.find((c) => c.isCamera);
  const baseFov = hero?.fov ?? 27;
  const camera = new THREE.PerspectiveCamera(baseFov, innerWidth / innerHeight, 0.05, 60);
  gltf.scene.updateMatrixWorld(true);
  if (hero) hero.matrixWorld.decompose(camera.position, camera.quaternion, camera.scale);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const size0 = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size0.x, size0.y, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(GRADE));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(camera.position).addScaledVector(forward, FOCUS);
  controls.update();
  const home = camera.position.clone().sub(controls.target).normalize().multiplyScalar(FOCUS * MAX_ZOOM);
  camera.position.copy(controls.target).add(home); // open fully zoomed out: the whole room in view
  controls.update();
  controls.enableDamping = true;
  // Orbit, zoom and pan near the view of the render: the orbit stays in front of the room, and the pan may never show more than the fully zoomed-out view does.
  const az = controls.getAzimuthalAngle();
  const pol = controls.getPolarAngle();
  Object.assign(controls, {
    enablePan: true, screenSpacePanning: true, minDistance: FOCUS * 0.55, maxDistance: FOCUS * MAX_ZOOM,
    minAzimuthAngle: az - ORBIT_LEFT, maxAzimuthAngle: az + ORBIT_RIGHT, minPolarAngle: Math.max(0.2, pol - 0.3), maxPolarAngle: Math.min(1.5, pol + 0.3),
  });
  const homeTarget = controls.target.clone();
  const basis = { right: new THREE.Vector3(), up: new THREE.Vector3(), back: new THREE.Vector3(), offset: new THREE.Vector3(), goal: new THREE.Vector3() };
  /** The nearest allowed target: in the view plane the target may move by what the current zoom hides of the zoomed-out view. */
  function panGoal() {
    const { right, up, back, offset, goal } = basis;
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, back);
    const reach = Math.max(0, FOCUS * MAX_ZOOM - camera.position.distanceTo(controls.target)) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    offset.copy(controls.target).sub(homeTarget);
    const x = THREE.MathUtils.clamp(offset.dot(right), -reach * camera.aspect, reach * camera.aspect);
    const y = THREE.MathUtils.clamp(offset.dot(up), -reach, reach);
    return goal.copy(homeTarget).addScaledVector(right, x).addScaledVector(up, y);
  }
  // Smooth navigation: heavier damping on the orbit, and the wheel eases the distance towards a goal (OrbitControls would jump one step per tick).
  Object.assign(controls, { dampingFactor: 0.08, rotateSpeed: 0.7, panSpeed: 0.8 });
  let zoomGoal = camera.position.distanceTo(controls.target);
  let lastDistance = zoomGoal;
  let lastTick = performance.now();
  const onWheel = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation(); // OrbitControls' own wheel handler must not run (touch pinch still uses it)
    zoomGoal = THREE.MathUtils.clamp(zoomGoal * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), controls.minDistance, controls.maxDistance);
  };
  renderer.domElement.addEventListener('wheel', onWheel, { capture: true, passive: false });
  function easeZoom() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    const distance = camera.position.distanceTo(controls.target);
    if (Math.abs(distance - lastDistance) > 1e-3) zoomGoal = distance; // something else moved the camera (pinch, pan limit): follow it
    if (Math.abs(zoomGoal - distance) > 1e-4) {
      const next = distance + (zoomGoal - distance) * (1 - Math.exp(-dt * 9));
      camera.position.sub(controls.target).setLength(next).add(controls.target);
      lastDistance = next;
    } else lastDistance = distance;
  }
  const shiftView = (delta) => { controls.target.add(delta); camera.position.add(delta); };
  let dragging = false;
  const onDown = () => { dragging = true; };
  const onUp = () => { dragging = false; };
  renderer.domElement.addEventListener('pointerdown', onDown);
  addEventListener('pointerup', onUp);
  /** Past the limit the view is pulled back like a spring, with the same exponential glide while dragging and after release. */
  function keepPanInside() {
    const goal = panGoal();
    const over = controls.target.distanceTo(goal);
    if (over < 1e-4) return;
    // one exponential pull for drag and release: the speed stays continuous when the pointer lets go, so there is no stop before the glide
    shiftView(goal.sub(controls.target).multiplyScalar(1 - 0.9 ** gsap.ticker.deltaRatio(60)));
  }

  // Quality governor for weak machines: when frames stay slow, drop fur layers first, then the render resolution (one step at a time).
  let frameMs = 16;
  let lastFrame = 0;
  let slowFrames = 0;
  let quality = 0;
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
  function lowerQuality(r) {
    quality += 1;
    if (quality === 1) fur?.setDetail(2);
    else if (quality === 2) { fur?.setDetail(4); r.setPixelRatio(Math.min(r.getPixelRatio(), 1)); composer.setPixelRatio(r.getPixelRatio()); }
    else if (quality === 3) { r.setPixelRatio(Math.min(r.getPixelRatio(), 0.75)); composer.setPixelRatio(r.getPixelRatio()); }
  }
  function govern(r) {
    const now = performance.now();
    const dt = now - lastFrame;
    lastFrame = now;
    if (dt > 250) return; // tab was hidden or the page was busy: not a rendering cost
    frameMs += (dt - frameMs) * 0.05;
    slowFrames = frameMs > 26 ? slowFrames + 1 : 0;
    if (slowFrames > 90 && quality < 3) { slowFrames = 0; frameMs = 16; lowerQuality(r); }
  }
  if (lowEnd) fur?.setDetail(2);

  const labels = ['Metamer_A', 'Metamer_B'].map((name) => ({
    object: gltf.scene.getObjectByName(name),
    el: root.querySelector(name.endsWith('A') ? '#sp-cloth-a' : '#sp-cloth-b'),
    text: '',
  }));
  const tmp = new THREE.Vector3();
  const size = new THREE.Vector2();
  let labeler = () => '';

  const setColour = (m, c) => m.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);

  function drawAtlas(side, patches) {
    const g = sides[side].canvas.getContext('2d');
    g.fillStyle = '#050505';
    g.fillRect(0, 0, 6 * CELL + 2 * MARGIN, 4 * CELL + 2 * MARGIN);
    patches.forEach((c, i) => {
      g.fillStyle = `rgb(${c.map(Math.round).join(',')})`;
      g.fillRect(MARGIN + (i % 6) * CELL + 2, MARGIN + Math.floor(i / 6) * CELL + 2, CELL - 4, CELL - 4);
    });
    sides[side].texture.needsUpdate = true;
  }

  const paint = (side) => {
    for (const [name, c] of Object.entries(painted[side].materials)) for (const m of instances.get(name) ?? []) setColour(m, c);
    for (const [name, [sat, gain]] of Object.entries(TUNE)) {
      for (const m of instances.get(name) ?? []) {
        const l = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
        m.color.setRGB((l + (m.color.r - l) * sat) * gain, (l + (m.color.g - l) * sat) * gain, (l + (m.color.b - l) * sat) * gain);
      }
    }
    if (chartMaterial) chartMaterial.map = sides[side].texture;
    if (rugMaterial && painted[side].materials[rugMaterial.name]) {
      const { colour, mix, gain } = RUG_CREAM;
      const cream = painted[side].materials[rugMaterial.name].map((v, i) => Math.min(255, (v * (1 - mix) + colour[i] * mix) * gain));
      setColour(rugMaterial, cream);
      fur?.paint(cream);
    }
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
    /** labeler(index, side) returns the label text of cloth A (0) or B (1) for the half of the view it is in. */
    setLabeler(fn) { labeler = fn; },
    /** splitPx: CSS pixel x of the split bar, to tell which half each label is in. */
    update(splitPx) {
      controls.update();
      easeZoom();
      keepPanInside();
      const time = performance.now() / 1000;
      shaft.material.uniforms.uTime.value = time;
      const { width, height } = renderer.domElement.getBoundingClientRect();
      labels.forEach((label, i) => {
        if (!label.object || !label.el) return;
        label.object.getWorldPosition(tmp).project(camera);
        const x = ((tmp.x + 1) / 2) * width;
        const text = labeler(i, x < splitPx ? 'left' : 'right');
        if (text !== label.text) { label.text = text; label.el.textContent = text; }
        // Keep labels stationary on each armchair, clamped only to viewport edges.
        const halfW = label.el.offsetWidth * 0.5;
        const drawX = Math.max(8 + halfW, Math.min(width - 8 - halfW, x));
        label.el.style.transform = `translate(${drawX}px, ${((1 - tmp.y) / 2) * height}px) translate(-50%, 12px)`;
      });
    },
    resize(w, h) {
      // The render is 16:9: keep its vertical field of view on wide screens and its horizontal one on narrow screens.
      const tall = Math.tan(THREE.MathUtils.degToRad(baseFov) / 2);
      camera.fov = Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(tall * Math.max(1, (16 / 9) / (w / h)))));
      camera.updateProjectionMatrix();
      applyHudViewOffset(camera, root, w, h);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    /** splitPx: CSS pixel x of the split bar. */
    render(r, splitPx) {
      if (!painted.left) return;
      govern(r);
      r.getSize(size);
      const x = Math.min(Math.max(splitPx, 0), size.x);
      r.setScissorTest(true);
      for (const [side, from, width] of [['left', 0, x], ['right', x, size.x - x]]) {
        if (width <= 0) continue;
        paint(side);
        r.setScissor(from, 0, width, size.y);
        composer.render();
      }
      r.setScissorTest(false);
    },
    dispose() {
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('wheel', onWheel, { capture: true });
      removeEventListener('pointerup', onUp);
      controls.dispose();
      sun.dispose();
      renderer.shadowMap.type = previousShadowType;
      renderer.shadowMap.autoUpdate = true;
      renderer.shadowMap.needsUpdate = true;
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      glass.dispose();
      composer.dispose();
      Object.values(aoMaps).forEach((t) => t?.dispose());
      fur?.dispose();
      shaft.material.dispose();
      shaft.geometry.dispose();
      for (const { texture } of Object.values(sides)) texture.dispose();
      disposeObject(scene);
      draco.dispose();
    },
  };
}
