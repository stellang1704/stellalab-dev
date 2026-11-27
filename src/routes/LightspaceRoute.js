import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../core/assets.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { clientToNdc } from '../core/viewport.js';
import { applyHudViewOffset, caseStudy, fmt } from '../core/ui.js';
import {
  LIGHTING_SCENARIOS, DEG2RAD, lambertRadiance, compareTrend, fitPowerLawExponent,
} from '../math/lightspaceMath.js';

/**
 * Project 01 — Hybrid Architectural Lighting (scaffold).
 * Static GI: three lightmaps on uv1 (procedural placeholders until the Cycles bakes land).
 * Dynamic: one DirectionalLight (PCFSoftShadowMap) + low HemisphereLight delta-fill.
 * aoMap is ALWAYS null (AGENTS.md §2). Heatmap = per-material clay override that keeps lightMap.
 */

const DEFAULT_PENTHOUSE_GLB = null; // Set to '/models/lightspace/penthouse.glb' when exported
const HEATMAP_REF = 1.2; // fixed reference scale (linear radiance) shared by all scenarios
const EYE_HEIGHT = 1.65;
const WAYPOINTS = {
  Living: { pos: [-3.5, EYE_HEIGHT, 2.5], target: [-1, 1.3, -1] },
  'Kitchen & Dining': { pos: [2.2, EYE_HEIGHT, 2.6], target: [2.6, 1.1, -1.5] },
  'Master Bedroom': { pos: [3.5, 3.125 + EYE_HEIGHT, 2.2], target: [3.5, 3.125 + 1.2, -1.5] },
  Balcony: { pos: [0, EYE_HEIGHT, 5.8], target: [0, 1.4, 0] },
};
const MACRO = { pos: [11, 13, 13], target: [0, 0, 0] };
const NAV_HINTS = {
  dollhouse: '<span class="hint-fine">Drag to orbit · Scroll to zoom</span><span class="hint-coarse">1-finger orbit · Pinch to zoom</span> · Roof hidden for cutaway view',
  click: '<span class="hint-fine">Click</span><span class="hint-coarse">Tap</span> any floor spot to glide there · Drag to look around',
  wasd: '<span class="hint-fine">WASD or Arrow keys to walk · Drag to look around</span><span class="hint-coarse">1-finger drag to look · Use Click-to-Move on touch</span>',
};

let ctx = null;

// ───────────────────────── placeholder lightmaps (uv1) ─────────────────────────
function makePlaceholderLightmap(tint, strength) {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / (N - 1), v = y / (N - 1);
    const vignette = 1 - 0.55 * Math.hypot(u - 0.5, v - 0.5) * 1.6;
    const s = Math.max(vignette, 0.15) * strength;
    const i = (y * N + x) * 4;
    data[i] = Math.min(255, tint.r * s * 255);
    data[i + 1] = Math.min(255, tint.g * s * 255);
    data[i + 2] = Math.min(255, tint.b * s * 255);
    data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace; // linear data
  tex.channel = 1; // sample with the second UV set (uv1)
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function withUv1(geometry) {
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());
  return geometry;
}

// ───────────────────────── PointLight 1/d² · cos θ test ─────────────────────────
/**
 * Renders a white Lambert receiver lit by a single PointLight(decay 2, distance 0) into a
 * FloatType render target and reads back the centre pixel in LINEAR space (no tone mapping).
 */
function runPointLightTest(renderer) {
  const S = 63; // odd size → pixel 31 centre is exactly the receiver origin
  const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true });
  const scene = new THREE.Scene();
  const receiver = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  scene.add(receiver);
  const I = 10;
  const light = new THREE.PointLight(0xffffff, I, 0, 2);
  light.castShadow = false;
  scene.add(light);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  cam.position.set(0, 0, 20);
  cam.lookAt(0, 0, 0);

  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 1);
  const px = new Float32Array(4);
  const sample = (lx, ly, lz) => {
    light.position.set(lx, ly, lz);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 31, 31, 1, 1, px);
    return px[0];
  };

  const distances = [0.5, 0.75, 1, 1.5, 2, 3, 4, 5];
  const dMeasured = distances.map((d) => sample(0, 0, d));
  const dTheory = distances.map((d) => lambertRadiance(I, d, 0));
  const angles = [0, 15, 30, 45, 60, 75];
  const D = 2;
  const aMeasured = angles.map((a) => sample(D * Math.sin(a * DEG2RAD), 0, D * Math.cos(a * DEG2RAD)));
  const aTheory = angles.map((a) => lambertRadiance(I, D, a * DEG2RAD));

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  rt.dispose();
  disposeObject(scene);

  const dc = compareTrend(dMeasured, dTheory);
  const ac = compareTrend(aMeasured, aTheory);
  return {
    distances, angles,
    distanceMaxAbsError: dc.maxAbsError,
    angleMaxAbsError: ac.maxAbsError,
    maxAbsError: Math.max(dc.maxAbsError, ac.maxAbsError),
    exponent: fitPowerLawExponent(distances, dMeasured),
    absoluteRatio: dMeasured[2] / dTheory[2], // ≈ 1 if Three.js uses albedo/π · I/d²
    dMeasured, aMeasured,
  };
}

// ───────────────────────── heatmap (clay override) ─────────────────────────
function makeClayHeatmapMaterial(orig, uniforms) {
  const m = orig.clone(); // shares textures — lightMap on uv1 is preserved
  m.color = new THREE.Color(0xffffff);
  m.map = null;
  m.aoMap = null;
  m.toneMapped = false; // false-colour output is not tone-mapped
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRefScale = uniforms.uRefScale;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform float uRefScale;
vec3 heatRamp(float t){ t = clamp(t,0.,1.);
  if(t < 1./3.) return vec3(0., t*3., 1.-t*3.);
  if(t < 2./3.) return vec3((t-1./3.)*3., 1., 0.);
  return vec3(1., 1.-(t-2./3.)*3., 0.); }
void main() {`)
      .replace('#include <opaque_fragment>', `float Erel = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) / uRefScale;
gl_FragColor = vec4(heatRamp(Erel), 1.0);`);
  };
  m.customProgramCacheKey = () => 'clay-heatmap-v1';
  return m;
}

// ───────────────────────── scene ─────────────────────────
function buildPenthouse(lightmaps) {
  const group = new THREE.Group();
  const meshes = [];
  const mat = (color, roughness = 0.8) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, lightMap: lightmaps.daylight, lightMapIntensity: 1, aoMap: null });
  const add = (geo, material, pos, name, { cast = true, receive = true } = {}) => {
    const m = new THREE.Mesh(withUv1(geo), material);
    m.position.set(...pos);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.name = name;
    group.add(m);
    meshes.push(m);
    return m;
  };
  const travertine = 0xd9cbb3, wood = 0x4a3426, plaster = 0xe9e6df, stone = 0x8a8580;
  add(new THREE.BoxGeometry(14, 0.2, 10), mat(stone, 0.6), [0, -0.1, 0], 'Floor', { cast: false });
  add(new THREE.BoxGeometry(14, 6, 0.2), mat(plaster), [0, 3, -5], 'Wall N');
  add(new THREE.BoxGeometry(0.2, 6, 10), mat(travertine, 0.7), [-7, 3, 0], 'Wall W (travertine)');
  add(new THREE.BoxGeometry(0.2, 6, 10), mat(plaster), [7, 3, 0], 'Wall E');
  const ceiling = add(new THREE.BoxGeometry(14, 0.2, 10), mat(plaster), [0, 6.1, 0], 'Ceiling', { cast: true });
  // Mezzanine (double-height living room on the west side stays open)
  add(new THREE.BoxGeometry(7, 0.25, 10), mat(plaster), [3.5, 3, 0], 'Mezzanine slab');
  add(new THREE.BoxGeometry(2.6, 0.95, 1.1), mat(wood, 0.5), [3.2, 0.475, -2], 'Kitchen island');
  add(new THREE.BoxGeometry(2.2, 0.75, 1.0), mat(wood, 0.55), [2, 0.375, 1.2], 'Dining table');
  add(new THREE.BoxGeometry(3, 0.8, 1.1), mat(0x6b6f78, 0.9), [-3.5, 0.4, -1.8], 'Sofa');
  for (let i = 0; i < 10; i++) {
    add(new THREE.BoxGeometry(1.1, 0.3, 0.32), mat(travertine, 0.7), [-6.3, 0.15 + i * 0.3, 3.8 - i * 0.32], `Stair ${i + 1}`);
  }
  add(new THREE.BoxGeometry(14, 0.2, 2.5), mat(stone, 0.7), [0, -0.1, 6.25], 'Balcony', { cast: false });
  return { group, meshes, ceiling };
}

function sunDirection(azDeg, elDeg) {
  const az = azDeg * DEG2RAD, el = elDeg * DEG2RAD;
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
}

export default {
  id: 'lightspace',
  title: 'Lightspace',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    const controlsHTML = `
      <div class="hud-cta-row">
        <span class="hud-cta-label">Scenario</span>
        <div class="row" id="ls-scen">
          ${Object.values(LIGHTING_SCENARIOS).map((s) => `<button data-s="${s.id}" class="${s.id === 'daylight' ? 'on' : ''}">${s.label}</button>`).join('')}
        </div>
      </div>
      <label>Sun azimuth <input id="ls-az" type="range" min="0" max="360" step="1" /><output id="ls-az-o"></output></label>
      <label>Sun elevation <input id="ls-el" type="range" min="-10" max="80" step="1" /><output id="ls-el-o"></output></label>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Navigation</span>
        <div class="row" id="ls-nav-mode">
          <button data-nav="dollhouse" class="on" data-tip="Overhead 360° cutaway view">Dollhouse</button>
          <button data-nav="click" data-tip="Click floor spot to glide there">Click-to-Move</button>
          <button data-nav="wasd" data-tip="Walk freely with WASD / Arrows">WASD Walk</button>
        </div>
      </div>
      <p class="mono" id="ls-nav-hint" style="margin:0;font-size:11px;color:var(--text-subtle)">${NAV_HINTS.dollhouse}</p>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Waypoints</span>
        <div class="row" id="ls-view">
          ${Object.keys(WAYPOINTS).map((w) => `<button data-v="${w}">${w}</button>`).join('')}
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Overlay</span>
        <div class="row"><button id="ls-heat">Relative illuminance heatmap</button></div>
      </div>
      <div class="hud-section-divider">// GPU &amp; RADIOMETRIC VALIDATION</div>
      <table class="metrics" id="ls-metrics"></table>`;

    root.innerHTML = caseStudy({
      kicker: 'Pillar 01 // Real-Time Lighting & Spatial Illumination',
      title: 'Hybrid Architectural Lighting',
      subtitle: 'Architectural Lightspace (duplex penthouse) — 6-zone time-of-day lightmap interpolation and 3-mode interactive tour.',
      controls: controlsHTML,
      stages: {
        Problem: '<p>Offline GI is physically rich but static; discrete lightmap swaps pop abruptly when scrubbing sun elevation, while hemisphere fill leaks sky light indoors. A double-height duplex penthouse spanning high noon, daylight, golden hour, and night needs smooth, leak-free indirect bounce and intuitive navigation in a browser.</p>',
        Objective: '<p>Continuously interpolate precomputed indirect light (4 elevation keyframes across 6 <code>uv1</code> zones) alongside a dynamic direct sun, pair it with 3-mode virtual tour navigation, and validate the renderer’s falloff model.</p>',
        'Technical Approach': `<ul><li>Linear sRGB pipeline &rarr; ACES Filmic output.</li><li>6-zone &times; 4-keyframe lightmaps on <code>uv1</code>, blended via 2-texture GLSL linear mix (<code>aoMap = null</code>).</li>
          <li>DirectionalLight + PCFSoftShadowMap with on-demand shadow updates; zero HemisphereLight sky leak.</li>
          <li>3-mode tour: <code>Click-to-Move</code> floor reticle, <code>WASD Walk</code> with low-poly <code>Collider_*</code> proxies, and <code>Dollhouse</code> ceiling cutaway.</li>
          <li>Heatmap: per-material white clay override preserving blended <code>lightMap</code>, fixed reference scale.</li>
          <li>Validation: <code>E_rel &prop; I&middot;cos&theta;/d&sup2;</code>, PointLight(decay 2, distance 0), FloatType readback before tone mapping.</li></ul>`,
        Implementation: '<p class="muted">Scaffold: procedural geometry and placeholder lightmaps with 3-mode navigation UI; upgrading to continuous elevation bracketing (&minus;10&deg; to 90&deg;), 6-zone FloatType registry, and Draco <code>.glb</code> + KTX2 (UASTC linear) Cycles bakes.</p>',
        Evaluation: '<p>Live GPU readback results are shown in the metrics table above (also exported to <code>window.__STELLALAB_TELEMETRY__</code>).</p>',
        Limitations: '<ul><li>Static GI does not recompute bounces when rotating sun azimuth (azimuth drives direct shadows; indirect lightmaps are parameterized by sun elevation).</li><li>No real-time planar or screen-space reflections (SSR).</li><li>Relative, uncalibrated illuminance &mdash; no lux metering claims.</li></ul>',
      },
    });

    // Lightmaps preloaded for instant switching
    const lightmaps = {
      daylight: makePlaceholderLightmap({ r: 0.85, g: 0.92, b: 1.0 }, 0.9),
      golden: makePlaceholderLightmap({ r: 1.0, g: 0.72, b: 0.45 }, 0.75),
      night: makePlaceholderLightmap({ r: 1.0, g: 0.78, b: 0.55 }, 0.55),
    };
    Object.values(lightmaps).forEach((t) => renderer.initTexture(t));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fb6cc);
    scene.fog = new THREE.FogExp2(0x9fb6cc, 0.012);
    const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 200);
    camera.position.set(...MACRO.pos);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...MACRO.target);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.49;

    const { group, meshes, ceiling } = buildPenthouse(lightmaps);
    scene.add(group);
    let alive = true;
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    const gltfLoader = new GLTFLoader(loadingManager);
    gltfLoader.setDRACOLoader(draco);
    if (DEFAULT_PENTHOUSE_GLB) {
      group.visible = false;
      const loadPenthouse = () =>
        loadGlbWithRetry(gltfLoader, DEFAULT_PENTHOUSE_GLB, { isAlive: () => alive })
          .then((gltf) => {
            if (!alive) { disposeObject(gltf.scene); return; }
            scene.add(gltf.scene);
          })
          .catch(() => {
            if (alive) showAssetRetryBanner(root, 'penthouse.glb', loadPenthouse);
          });
      await loadPenthouse();
      if (!alive) return;
    }
    // Exterior massing (skyline)
    const city = new THREE.Group();
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x5d6673, roughness: 0.9 });
    for (let i = 0; i < 40; i++) {
      const h = 10 + Math.random() * 40;
      const b = new THREE.Mesh(new THREE.BoxGeometry(4 + Math.random() * 4, h, 4 + Math.random() * 4), cityMat);
      const a = Math.random() * Math.PI * 2, r = 35 + Math.random() * 40;
      b.position.set(Math.cos(a) * r, h / 2 - 30, Math.sin(a) * r);
      city.add(b);
    }
    scene.add(city);

    const sun = new THREE.DirectionalLight(0xfff1dd, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 60 });
    sun.shadow.bias = -0.0004;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x6b5a48, 0);
    scene.add(hemi);
    const cove = new THREE.PointLight(0xffc78a, 0, 0, 2);
    cove.position.set(-2, 5.4, -1);
    scene.add(cove);

    const state = { scenario: 'daylight', az: 135, el: 45, heat: false, view: 'dollhouse', navMode: 'dollhouse', keys: new Set() };
    const uniforms = { uRefScale: { value: HEATMAP_REF } };
    const originals = new Map(meshes.map((m) => [m, m.material]));
    const clays = new Map(meshes.map((m) => [m, makeClayHeatmapMaterial(m.material, uniforms)]));
    const walkMeshes = meshes.filter((m) => m.name === 'Floor' || m.name === 'Mezzanine slab' || m.name === 'Balcony');

    // Subtle floor target reticle ring for Click-to-Move mode
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 32),
      new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    reticle.rotation.x = -Math.PI / 2;
    reticle.visible = false;
    scene.add(reticle);

    const azSlider = document.getElementById('ls-az');
    const elSlider = document.getElementById('ls-el');
    const azOut = document.getElementById('ls-az-o');
    const elOut = document.getElementById('ls-el-o');

    const applySun = () => {
      const s = LIGHTING_SCENARIOS[state.scenario];
      const dir = sunDirection(state.az, state.el);
      sun.position.copy(dir.multiplyScalar(25));
      sun.visible = s.sun && state.el > 0;
      // Delta-fill only for the deviation from the canonical baked angle (avoid double-counting the baked sky)
      const dev = s.sun ? Math.abs(state.el - s.sunElevationDeg) / 90 : 0;
      hemi.intensity = 0.6 * dev;
      azOut.textContent = `${Math.round(state.az)}°`;
      elOut.textContent = `${Math.round(state.el)}°`;
    };
    const setScenario = (id, animate = true) => {
      const s = LIGHTING_SCENARIOS[id];
      state.scenario = id;
      for (const m of meshes) {
        originals.get(m).lightMap = lightmaps[id];
        clays.get(m).lightMap = lightmaps[id];
      }
      const bg = new THREE.Color(id === 'night' ? 0x0b0f1a : id === 'golden' ? 0xd99a6c : 0x9fb6cc);
      sun.color.set(id === 'golden' ? 0xffb070 : 0xfff1dd);
      scene.fog.color = scene.background;

      if (ctx?.scenTween) ctx.scenTween.kill();
      if (!animate) {
        state.az = s.sunAzimuthDeg;
        state.el = s.sunElevationDeg;
        azSlider.value = state.az;
        elSlider.value = state.el;
        cove.intensity = s.coveLed * 25;
        scene.background.copy(bg);
        applySun();
        publish();
        return;
      }

      gsap.to(cove, { intensity: s.coveLed * 25, duration: 0.8, ease: 'power2.inOut' });
      gsap.to(scene.background, { r: bg.r, g: bg.g, b: bg.b, duration: 0.8, ease: 'power2.inOut' });
      const tween = gsap.to(state, {
        az: s.sunAzimuthDeg,
        el: s.sunElevationDeg,
        duration: 0.8,
        ease: 'power2.inOut',
        onUpdate: () => {
          azSlider.value = Math.round(state.az);
          elSlider.value = Math.round(state.el);
          applySun();
        },
        onComplete: publish,
      });
      if (ctx) ctx.scenTween = tween;
    };
    const setHeat = (on) => {
      state.heat = on;
      for (const m of meshes) m.material = on ? clays.get(m) : originals.get(m);
      document.getElementById('ls-heat').classList.toggle('on', on);
      publish();
    };
    const goTo = (name) => {
      state.view = name;
      const isDollhouse = name === 'dollhouse';
      const wp = isDollhouse ? MACRO : WAYPOINTS[name];
      if (!wp) return;
      ceiling.visible = !isDollhouse; // Dollhouse cutaway hides the roof automatically
      controls.maxPolarAngle = isDollhouse ? Math.PI * 0.49 : Math.PI * 0.85;
      gsap.to(camera.position, { x: wp.pos[0], y: wp.pos[1], z: wp.pos[2], duration: 1.4, ease: 'power3.inOut' });
      gsap.to(controls.target, { x: wp.target[0], y: wp.target[1], z: wp.target[2], duration: 1.4, ease: 'power3.inOut' });
      document.querySelectorAll('#ls-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === name));
    };
    const setNavMode = (mode) => {
      state.navMode = mode;
      reticle.visible = false;
      document.querySelectorAll('#ls-nav-mode button').forEach((b) => b.classList.toggle('on', b.dataset.nav === mode));
      const hintEl = document.getElementById('ls-nav-hint');
      if (hintEl) hintEl.innerHTML = NAV_HINTS[mode] ?? '';
      if (mode === 'dollhouse') {
        goTo('dollhouse');
      } else if (state.view === 'dollhouse') {
        goTo('Living');
      } else {
        ceiling.visible = true;
        controls.maxPolarAngle = Math.PI * 0.85;
      }
    };

    // Validation runs once on mount, on the shared renderer, before the first frame of this view
    const test = runPointLightTest(renderer);
    const publish = () => {
      const aoMapNullAll = meshes.every((m) => originals.get(m).aoMap === null && clays.get(m).aoMap === null);
      const lightMapOnUv1 = meshes.every((m) => m.material.lightMap?.channel === 1 && !!m.geometry.attributes.uv1);
      setRouteMetrics('lightspace', {
        scenario: state.scenario, heatmap: state.heat, aoMapNullAll, lightMapOnUv1,
        toneMapping: renderer.toneMapping === THREE.ACESFilmicToneMapping ? 'ACESFilmic' : renderer.toneMapping,
        outputColorSpace: renderer.outputColorSpace,
        pointLightTest: {
          maxAbsError: test.maxAbsError, distanceMaxAbsError: test.distanceMaxAbsError,
          angleMaxAbsError: test.angleMaxAbsError, exponent: test.exponent, absoluteRatio: test.absoluteRatio,
        },
      });
      const ok = (b) => `<span class="${b ? 'pass' : 'fail'}">${b ? 'PASS' : 'FAIL'}</span>`;
      document.getElementById('ls-metrics').innerHTML = `
        <tr><td>aoMap = null (all materials)</td><td>${ok(aoMapNullAll)}</td></tr>
        <tr><td>lightMap on uv1</td><td>${ok(lightMapOnUv1)}</td></tr>
        <tr><td>1/d² sweep max |Δ| (GPU)</td><td>${fmt(test.distanceMaxAbsError)}</td></tr>
        <tr><td>cos θ sweep max |Δ| (GPU)</td><td>${fmt(test.angleMaxAbsError)}</td></tr>
        <tr><td>fitted exponent k (expect −2)</td><td>${fmt(test.exponent, 5)}</td></tr>
        <tr><td>measured / (albedo/π·I/d²)</td><td>${fmt(test.absoluteRatio, 5)}</td></tr>`;
    };

    // UI wiring
    root.querySelector('#ls-scen').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      root.querySelectorAll('#ls-scen button').forEach((x) => x.classList.toggle('on', x === b));
      setScenario(b.dataset.s);
    });
    root.querySelector('#ls-nav-mode').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) setNavMode(b.dataset.nav);
    });
    root.querySelector('#ls-view').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (state.navMode === 'dollhouse') setNavMode('click');
      goTo(b.dataset.v);
    });
    root.querySelector('#ls-heat').addEventListener('click', () => setHeat(!state.heat));
    azSlider.addEventListener('input', (e) => { ctx?.scenTween?.kill(); state.az = +e.target.value; applySun(); });
    elSlider.addEventListener('input', (e) => { ctx?.scenTween?.kill(); state.el = +e.target.value; applySun(); });

    // Click-to-Move raycaster & WASD Walk keyboard handlers
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downPt = null;
    const onPointerMove = (e) => {
      if (state.navMode !== 'click') { reticle.visible = false; return; }
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(walkMeshes, false)[0];
      if (hit) {
        reticle.position.set(hit.point.x, hit.point.y + 0.015, hit.point.z);
        reticle.visible = true;
      } else {
        reticle.visible = false;
      }
    };
    const onPointerDown = (e) => {
      if (e.target === renderer.domElement) downPt = [e.clientX, e.clientY];
    };
    const onPointerUp = (e) => {
      if (state.navMode !== 'click' || e.target !== renderer.domElement || !downPt) return;
      const dragged = Math.hypot(e.clientX - downPt[0], e.clientY - downPt[1]) > 5;
      downPt = null;
      if (dragged) return;
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(walkMeshes, false)[0];
      if (!hit) return;
      const look = controls.target.clone().sub(camera.position);
      const nextPos = new THREE.Vector3(hit.point.x, hit.point.y + EYE_HEIGHT, hit.point.z);
      const nextTarget = nextPos.clone().add(look);
      gsap.to(camera.position, { x: nextPos.x, y: nextPos.y, z: nextPos.z, duration: 0.9, ease: 'power2.out' });
      gsap.to(controls.target, { x: nextTarget.x, y: nextTarget.y, z: nextTarget.z, duration: 0.9, ease: 'power2.out' });
    };
    const onKeyDown = (e) => state.keys.add(e.code);
    const onKeyUp = (e) => state.keys.delete(e.code);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    setScenario('daylight', false);
    ceiling.visible = false;

    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    const move = new THREE.Vector3();
    ctx = { scene, camera, renderer, cove, controls, lightmaps, clays, originals, scenTween: null, onPointerMove, onPointerDown, onPointerUp, onKeyDown, onKeyUp };
    sm.setView({
      scene,
      camera,
      resize: (w, h) => applyHudViewOffset(camera, root, w, h),
      update: (dt) => {
        if (state.navMode === 'wasd' && state.keys.size) {
          camera.getWorldDirection(fwd);
          fwd.y = 0;
          if (fwd.lengthSq() > 1e-6) fwd.normalize();
          right.crossVectors(fwd, camera.up).normalize();
          move.set(0, 0, 0);
          if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) move.add(fwd);
          if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) move.sub(fwd);
          if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) move.add(right);
          if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) move.sub(right);
          if (move.lengthSq() > 0) {
            move.normalize().multiplyScalar(4.0 * dt);
            camera.position.add(move);
            controls.target.add(move);
            camera.position.x = THREE.MathUtils.clamp(camera.position.x, -6.5, 6.5);
            camera.position.z = THREE.MathUtils.clamp(camera.position.z, -4.5, 7.0);
          }
        }
        controls.update();
      },
    });
  },
  unmount() {
    if (!ctx) return;
    ctx.scenTween?.kill();
    gsap.killTweensOf([ctx.camera.position, ctx.controls.target, ctx.cove, ctx.scene.background]);
    ctx.renderer?.domElement?.removeEventListener('pointermove', ctx.onPointerMove);
    ctx.renderer?.domElement?.removeEventListener('pointerdown', ctx.onPointerDown);
    ctx.renderer?.domElement?.removeEventListener('pointerup', ctx.onPointerUp);
    window.removeEventListener('keydown', ctx.onKeyDown);
    window.removeEventListener('keyup', ctx.onKeyUp);
    ctx.controls.dispose();
    for (const m of ctx.clays.values()) m.dispose();
    Object.values(ctx.lightmaps).forEach((t) => t.dispose());
    disposeObject(ctx.scene);
    ctx = null;
  },
};
