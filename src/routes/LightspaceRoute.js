import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../core/assets.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { clientToNdc } from '../core/viewport.js';
import { applyHudViewOffset, caseStudy, createWasdCompass, fmt } from '../core/ui.js';
import {
  LIGHTING_SCENARIOS, DEG2RAD, lambertRadiance, compareTrend, fitPowerLawExponent,
} from '../math/lightspaceMath.js';

/**
 * Project 01 — Hybrid Architectural Lighting (scaffold).
 * Static GI: three lightmaps on uv1 (procedural placeholders until the Cycles bakes land).
 * Dynamic: one DirectionalLight (PCFSoftShadowMap) + low HemisphereLight delta-fill.
 * aoMap is ALWAYS null (AGENTS.md §2). Heatmap = per-material clay override that keeps lightMap.
 */

const DEFAULT_PENTHOUSE_GLB = '/models/lightspace/penthouse.glb';
const DEFAULT_CITY_GLB = '/models/lightspace/city_env.glb';
const HEATMAP_REF = 1.2; // fixed reference scale (linear radiance) shared by all scenarios
const EYE_HEIGHT = 1.65;
const WAYPOINTS = {
  Living: { label: 'Living', pos: [-3.5, EYE_HEIGHT, 2.5], target: [-1, 1.3, -1] },
  'Kitchen & Dining': { label: 'Kitchen', pos: [2.2, EYE_HEIGHT, 2.6], target: [2.6, 1.1, -1.5] },
  'Master Bedroom': { label: 'Bedroom', pos: [3.5, 3.125 + EYE_HEIGHT, 2.2], target: [3.5, 3.125 + 1.2, -1.5] },
  Balcony: { label: 'Balcony', pos: [0, EYE_HEIGHT, 5.8], target: [0, 1.4, 0] },
};
const MACRO = { pos: [11, 13, 13], target: [0, 0, 0] };
const NAV_HINTS = {
  dollhouse: '<span class="hint-fine">Drag: 360° orbit · Scroll: dolly</span><span class="hint-coarse">1-finger: orbit · Pinch: dolly</span> · Ceiling cutaway active',
  click: '<span class="hint-fine">Click floor</span><span class="hint-coarse">Tap floor</span> to raycast &amp; glide · Drag: look',
  wasd: '<span class="hint-fine">WASD / Arrows: walk · Drag: look</span><span class="hint-coarse">Drag compass stick: walk · 1-finger: look</span>',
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
  requiresWebGL: true,
  title: 'Lightspace',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    const controlsHTML = `
      <div class="hud-cta-row">
        <span class="hud-cta-label">Scenario</span>
        <div class="hud-cta-grid-2" id="ls-scen">
          ${Object.values(LIGHTING_SCENARIOS).map((s) => `<button data-s="${s.id}" class="${s.id === 'daylight' ? 'on' : ''}" data-tip="${s.sunElevationDeg}° elevation · ${s.sunAzimuthDeg}° azimuth">${s.label}</button>`).join('')}
        </div>
      </div>
      <label>Sun azimuth <input id="ls-az" type="range" min="0" max="360" step="1" /><output id="ls-az-o"></output></label>
      <label>Sun elevation <input id="ls-el" type="range" min="-10" max="90" step="1" /><output id="ls-el-o"></output></label>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Navigation</span>
        <div class="hud-cta-stack">
          <div class="hud-cta-grid-3" id="ls-nav-mode">
            <button data-nav="dollhouse" class="on" data-tip="Overhead 360° orbit with ceiling cutaway">Cutaway</button>
            <button data-nav="click" data-tip="Raycast floor target &amp; GSAP camera glide">Raycast</button>
            <button data-nav="wasd" data-tip="First-person WASD walkthrough on floor colliders">FPS</button>
          </div>
          <div class="hud-cta-grid-2" id="ls-cutaway-floor">
            <button data-floor="all" class="on" data-tip="Show both duplex levels with ceiling cutaway">Level 1 &amp; 2</button>
            <button data-floor="l1" data-tip="Section cut at Y = 2.85 m to inspect Level 1">Level 1 Only</button>
          </div>
          <p class="hud-nav-hint" id="ls-nav-hint">${NAV_HINTS.dollhouse}</p>
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Waypoints</span>
        <div class="hud-cta-grid-4" id="ls-view">
          ${Object.entries(WAYPOINTS).map(([k, w]) => `<button data-v="${k}" data-tip="Glide camera to ${k}">${w.label}</button>`).join('')}
        </div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">Overlay</span>
        <div class="row"><button id="ls-heat" data-tip="White-clay false-color irradiance proxy (not calibrated lux)">Relative illuminance heatmap</button></div>
      </div>
      <div class="hud-cta-row">
        <span class="hud-cta-label">WebXR</span>
        <div class="row"><button id="ls-vr" disabled data-tip="Checking WebXR immersive-vr support...">Enter VR</button></div>
      </div>
      <div class="hud-section-divider">// GPU &amp; RADIOMETRIC VALIDATION</div>
      <table class="metrics" id="ls-metrics"></table>`;

    root.innerHTML = caseStudy({
      kicker: 'Pillar 01 // Real-Time Lighting & Spatial Illumination',
      title: 'Hybrid Architectural Lighting',
      subtitle: 'Architectural Lightspace (rooftop duplex penthouse) — 4-state time-of-day lighting, 3-mode &amp; WebXR interactive tour, and GPU radiometric validation.',
      controls: controlsHTML,
      stages: {
        Problem: '<p>Offline GI is physically rich but static; discrete lightmap swaps pop abruptly when scrubbing sun elevation, while uncalibrated fill leaks sky light indoors. A rooftop double-height duplex spanning high noon, daylight, golden hour, and night needs smooth direct-to-indirect lighting transitions and intuitive multi-mode navigation in a browser.</p>',
        Objective: '<p>Pair 4 curated lighting states (High Noon, Natural Daylight, Golden Hour, Night Gathering) with smooth horizon fade and <code>uv1</code> lightmaps, provide <code>Cutaway</code> (Level 1 &amp; 2 / Level 1 Only), <code>Raycast</code>, <code>FPS</code>, and WebXR <code>immersive-vr</code> navigation, and verify the renderer’s physical falloff model on GPU.</p>',
        'Technical Approach': `<ul><li>Linear sRGB working space &rarr; ACES Filmic tone mapping; 4 curated states (75&deg;, 40&deg;, 12&deg;, &minus;8&deg;) with <code>smoothstep(0&deg;&ndash;12&deg;)</code> horizon fade.</li>
          <li>6-zone Draco <code>penthouse.glb</code> (<code>LM_struct1</code>, <code>LM_struct2</code> + cutaway <code>Ceiling</code> sharing <code>LM_struct2</code> UV1, <code>LM_living</code>, <code>LM_kitchen</code>, <code>LM_bed1</code>, <code>LM_circ</code> + <code>NoLM_*</code>) and rooftop <code>city_env.glb</code> skyline with <code>uv1</code> lightmaps (<code>aoMap = null</code>).</li>
          <li>DirectionalLight + PCFSoftShadowMap paired with eased GSAP transitions (<code>power4.inOut</code> / <code>power3.inOut</code>).</li>
          <li>3-mode tour: <code>Cutaway</code> (constrained orbit + <code>Y = 2.85 m</code> Level 1 section clip), <code>Raycast</code> (<code>Collider_Floor</code> ray-glide), and <code>FPS</code> (WASD eye-level walkthrough), plus WebXR <code>immersive-vr</code> controller teleportation.</li>
          <li>Heatmap: per-material white clay override preserving <code>uv1</code> <code>lightMap</code> against a fixed reference scale.</li>
          <li>Validation: <code>E_rel &prop; I&middot;cos&theta;/d&sup2;</code>, PointLight(decay 2, distance 0), FloatType readback before tone mapping.</li></ul>`,
        Implementation: '<p class="muted">Draco <code>penthouse.glb</code> and <code>city_env.glb</code> load in parallel via the shared <code>LoadingManager</code> with hidden procedural fallbacks, paired with a WebXR <code>local-floor</code> <code>cameraRig</code> for <code>Collider_Floor</code> teleportation; currently using 4 procedural <code>uv1</code> placeholder lightmaps while awaiting the 24 Cycles <code>.ktx2</code> bakes and continuous 2-texture GLSL elevation bracketing (&minus;10&deg; to 90&deg;).</p>',
        Evaluation: '<p>Live GPU readback results are shown in the metrics table above (also exported to <code>window.__STELLALAB_TELEMETRY__</code>).</p>',
        Limitations: '<ul><li>Placeholder <code>uv1</code> lightmaps currently swap per scenario until the 6-zone Cycles <code>.ktx2</code> bakes and 2-texture GLSL mix land.</li><li>Static GI captures sky indirect bounce only (no dynamic direct-sun bounce recomputation when rotating sun azimuth).</li><li>WebXR <code>immersive-vr</code> requires a WebXR-capable headset or browser emulator (unavailable on Safari iOS or standard desktop browsers without XR).</li><li>No real-time planar or screen-space reflections (SSR); relative, uncalibrated illumination visualization proxy &mdash; no photometric lux metering claims.</li></ul>',
      },
    });

    // Lightmaps preloaded for instant switching
    const lightmaps = {
      midday: makePlaceholderLightmap({ r: 0.96, g: 0.98, b: 1.0 }, 1.05),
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
    const cameraRig = new THREE.Group();
    cameraRig.add(camera);
    scene.add(cameraRig);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...MACRO.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    const applyNavConstraints = (mode) => {
      const isCutaway = mode === 'dollhouse';
      controls.enablePan = false;
      controls.enableZoom = isCutaway;
      controls.minDistance = isCutaway ? 13 : 0.1;
      controls.maxDistance = isCutaway ? 28 : 0.1;
      controls.minPolarAngle = isCutaway ? 0.2 : Math.PI * 0.18;
      controls.maxPolarAngle = isCutaway ? Math.PI * 0.36 : Math.PI * 0.82;
    };
    applyNavConstraints('dollhouse');

    const prevLocalClipping = renderer.localClippingEnabled;
    renderer.localClippingEnabled = true;
    const level1Plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 2.85);
    const penthouseMaterials = new Set();

    const fallback = buildPenthouse(lightmaps);
    fallback.group.visible = false;
    scene.add(fallback.group);

    const meshes = [];
    let ceiling = fallback.ceiling;
    let walkMeshes = [];
    const uniforms = { uRefScale: { value: HEATMAP_REF } };
    const originals = new Map();
    const clays = new Map();

    const registerMeshes = (list, { fromGlb = false } = {}) => {
      // A retry re-registers meshes: drop the previous overlay materials first.
      for (const [m, original] of originals) m.material = original;
      for (const m of clays.values()) m.dispose();
      meshes.length = 0;
      originals.clear();
      clays.clear();
      penthouseMaterials.clear();
      walkMeshes = [];
      for (const m of list) {
        if (m.name === 'Ceiling') ceiling = m;
        if (m.name === 'Collider_Floor') { m.visible = false; walkMeshes = [m]; continue; }
        if (m.name === 'Collider_Walls') { m.visible = false; continue; }
        if (!m.isMesh) continue;
        if (fromGlb) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
        if (m.material) penthouseMaterials.add(m.material);
        if (m.name.startsWith('NoLM_')) continue;
        m.material.aoMap = null;
        m.material.lightMap = lightmaps.daylight;
        m.material.lightMapIntensity = 1;
        m.material.needsUpdate = true;
        const clay = makeClayHeatmapMaterial(m.material, uniforms);
        penthouseMaterials.add(clay);
        meshes.push(m);
        originals.set(m, m.material);
        clays.set(m, clay);
      }
      if (!walkMeshes.length) {
        walkMeshes = list.filter((m) => m.name === 'Floor' || m.name === 'Mezzanine slab' || m.name === 'Balcony');
      }
    };

    // Re-applies scenario, heatmap, ceiling and section cut; assigned once those controls exist.
    let refreshViewState = () => {};
    let alive = true;
    const bust = import.meta.env?.DEV ? `?t=${Date.now()}` : '';
    const penthouseUrl = typeof window !== 'undefined' && window.__STELLALAB_LIGHTSPACE_GLB__ !== undefined
      ? window.__STELLALAB_LIGHTSPACE_GLB__
      : `${DEFAULT_PENTHOUSE_GLB}${bust}`;

    const city = new THREE.Group();
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x5d6673, roughness: 0.9 });
    for (let i = 0; i < 40; i++) {
      const h = 10 + Math.random() * 40;
      const b = new THREE.Mesh(new THREE.BoxGeometry(4 + Math.random() * 4, h, 4 + Math.random() * 4), cityMat);
      const a = Math.random() * Math.PI * 2, r = 35 + Math.random() * 40;
      b.position.set(Math.cos(a) * r, h / 2 - 48, Math.sin(a) * r);
      city.add(b);
    }
    city.visible = false;
    scene.add(city);

    const cityUrl = typeof window !== 'undefined' && window.__STELLALAB_LIGHTSPACE_CITY_GLB__ !== undefined
      ? window.__STELLALAB_LIGHTSPACE_CITY_GLB__
      : `${DEFAULT_CITY_GLB}${bust}`;

    const draco = (penthouseUrl || cityUrl) ? new DRACOLoader().setDecoderPath('/draco/') : null;
    const gltfLoader = draco ? new GLTFLoader(loadingManager).setDRACOLoader(draco) : null;
    const loadPromises = [];

    if (penthouseUrl) {
      const loadPenthouse = () =>
        loadGlbWithRetry(gltfLoader, penthouseUrl, { isAlive: () => alive })
          .then((gltf) => {
            if (!alive) { disposeObject(gltf.scene); return; }
            scene.remove(fallback.group);
            disposeObject(fallback.group);
            const glbMeshes = [];
            gltf.scene.traverse((c) => { if (c.isMesh) glbMeshes.push(c); });
            registerMeshes(glbMeshes, { fromGlb: true });
            scene.add(gltf.scene);
            refreshViewState();
          })
          .catch(() => {
            if (!alive) return;
            fallback.group.visible = true;
            registerMeshes(fallback.meshes);
            refreshViewState();
            showAssetRetryBanner(root, 'penthouse.glb', loadPenthouse);
          });
      loadPromises.push(loadPenthouse());
    } else {
      fallback.group.visible = true;
      registerMeshes(fallback.meshes);
    }

    if (cityUrl) {
      const loadCity = () =>
        loadGlbWithRetry(gltfLoader, cityUrl, { isAlive: () => alive })
          .then((gltf) => {
            if (!alive) { disposeObject(gltf.scene); return; }
            scene.remove(city);
            disposeObject(city);
            gltf.scene.traverse((c) => {
              if (c.isMesh) {
                c.castShadow = false;
                c.receiveShadow = true;
              }
            });
            scene.add(gltf.scene);
          })
          .catch(() => {
            if (!alive) return;
            city.visible = true;
            showAssetRetryBanner(root, 'city_env.glb', loadCity);
          });
      loadPromises.push(loadCity());
    } else {
      city.visible = true;
    }

    if (loadPromises.length) {
      await Promise.all(loadPromises);
      if (!alive) return;
    }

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

    const state = { scenario: 'daylight', az: 135, el: 45, heat: false, view: 'dollhouse', navMode: 'dollhouse', floor: 'all', keys: new Set() };
    const compass = createWasdCompass({ vertical: false, bottom: true });
    root.appendChild(compass.el);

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
      const horizonFade = THREE.MathUtils.smoothstep(state.el, 0, 12);
      sun.intensity = 3.0 * horizonFade;
      sun.visible = horizonFade > 0.001;
      // Delta-fill only for the deviation from the canonical baked angle (avoid double-counting the baked sky)
      const dev = s.sun ? Math.abs(state.el - s.sunElevationDeg) / 90 : 0;
      hemi.intensity = 0.6 * dev * horizonFade;
      azOut.textContent = `${Math.round(state.az)}°`;
      elOut.textContent = `${Math.round(state.el)}°`;
    };
    const applyLightmaps = () => {
      for (const m of meshes) {
        originals.get(m).lightMap = lightmaps[state.scenario];
        clays.get(m).lightMap = lightmaps[state.scenario];
      }
    };
    const setScenario = (id, animate = true) => {
      const s = LIGHTING_SCENARIOS[id];
      state.scenario = id;
      applyLightmaps();
      const bg = new THREE.Color(id === 'night' ? 0x0b0f1a : id === 'golden' ? 0xd99a6c : id === 'midday' ? 0xaec6de : 0x9fb6cc);
      sun.color.set(id === 'golden' ? 0xffb070 : id === 'midday' ? 0xfff8ef : 0xfff1dd);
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
    const applyFloorCut = () => {
      const activeCut = state.navMode === 'dollhouse' && state.floor === 'l1';
      const clip = activeCut ? [level1Plane] : [];
      for (const mat of penthouseMaterials) mat.clippingPlanes = clip;
      const floorRow = document.getElementById('ls-cutaway-floor');
      if (floorRow) {
        floorRow.hidden = state.navMode !== 'dollhouse';
        floorRow.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.floor === state.floor));
      }
    };
    const setHeat = (on) => {
      state.heat = on;
      for (const m of meshes) m.material = on ? clays.get(m) : originals.get(m);
      document.getElementById('ls-heat').classList.toggle('on', on);
      publish();
    };
    let isGliding = false;
    const goTo = (name) => {
      state.view = name;
      const isDollhouse = name === 'dollhouse';
      const wp = isDollhouse ? MACRO : WAYPOINTS[name];
      if (!wp) return;
      gsap.killTweensOf([camera.position, controls.target]);
      isGliding = true;
      controls.enabled = false;
      ceiling.visible = !isDollhouse; // Dollhouse cutaway hides the roof automatically
      applyFloorCut();
      let target = wp.target;
      if (!isDollhouse) {
        const dir = new THREE.Vector3(...wp.target).sub(new THREE.Vector3(...wp.pos)).normalize().multiplyScalar(0.1);
        target = [wp.pos[0] + dir.x, wp.pos[1] + dir.y, wp.pos[2] + dir.z];
      }
      gsap.to(camera.position, {
        x: wp.pos[0], y: wp.pos[1], z: wp.pos[2],
        duration: 1.75, ease: 'power4.inOut',
        onUpdate: () => camera.lookAt(controls.target),
        onComplete: () => {
          isGliding = false;
          applyNavConstraints(isDollhouse ? 'dollhouse' : state.navMode);
          controls.enabled = true;
          controls.update();
        },
      });
      gsap.to(controls.target, { x: target[0], y: target[1], z: target[2], duration: 1.75, ease: 'power4.inOut' });
      document.querySelectorAll('#ls-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === name));
    };
    const setNavMode = (mode) => {
      state.navMode = mode;
      reticle.visible = false;
      compass.setVisible(mode === 'wasd');
      document.querySelectorAll('#ls-nav-mode button').forEach((b) => b.classList.toggle('on', b.dataset.nav === mode));
      const hintEl = document.getElementById('ls-nav-hint');
      if (hintEl) hintEl.innerHTML = NAV_HINTS[mode] ?? '';
      if (mode === 'dollhouse') {
        goTo('dollhouse');
      } else if (state.view === 'dollhouse') {
        goTo('Living');
      } else {
        ceiling.visible = true;
        applyFloorCut();
        applyNavConstraints(mode);
        const lookDir = new THREE.Vector3();
        camera.getWorldDirection(lookDir);
        controls.target.copy(camera.position).addScaledVector(lookDir, 0.1);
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

    refreshViewState = () => {
      applyLightmaps();
      setHeat(state.heat);
      ceiling.visible = state.navMode !== 'dollhouse';
      applyFloorCut();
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
    root.querySelector('#ls-cutaway-floor').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      state.floor = b.dataset.floor;
      applyFloorCut();
    });
    root.querySelector('#ls-view').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (state.navMode === 'dollhouse') setNavMode('click');
      goTo(b.dataset.v);
    });
    root.querySelector('#ls-heat').addEventListener('click', () => setHeat(!state.heat));
    const syncScenarioButtons = (activeId = null) => {
      root.querySelectorAll('#ls-scen button').forEach((b) => b.classList.toggle('on', b.dataset.s === activeId));
    };
    const clearScenarioIfCustom = () => {
      const match = Object.values(LIGHTING_SCENARIOS).find(
        (s) => s.sunAzimuthDeg === state.az && s.sunElevationDeg === state.el,
      );
      syncScenarioButtons(match?.id ?? null);
    };
    azSlider.addEventListener('input', (e) => { ctx?.scenTween?.kill(); state.az = +e.target.value; clearScenarioIfCustom(); applySun(); });
    elSlider.addEventListener('input', (e) => { ctx?.scenTween?.kill(); state.el = +e.target.value; clearScenarioIfCustom(); applySun(); });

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
      gsap.killTweensOf([camera.position, controls.target]);
      isGliding = true;
      controls.enabled = false;
      const look = controls.target.clone().sub(camera.position).normalize().multiplyScalar(0.1);
      const nextPos = new THREE.Vector3(hit.point.x, hit.point.y + EYE_HEIGHT, hit.point.z);
      const nextTarget = nextPos.clone().add(look);
      gsap.to(camera.position, {
        x: nextPos.x, y: nextPos.y, z: nextPos.z,
        duration: 1.25, ease: 'power3.inOut',
        onUpdate: () => camera.lookAt(controls.target),
        onComplete: () => {
          isGliding = false;
          controls.enabled = true;
          controls.update();
        },
      });
      gsap.to(controls.target, { x: nextTarget.x, y: nextTarget.y, z: nextTarget.z, duration: 1.25, ease: 'power3.inOut' });
    };
    const onKeyDown = (e) => state.keys.add(e.code);
    const onKeyUp = (e) => state.keys.delete(e.code);
    // keyup never arrives once the window loses focus.
    const onBlur = () => state.keys.clear();
    window.addEventListener('blur', onBlur);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    setScenario('daylight', false);
    ceiling.visible = false;

    // WebXR immersive-vr setup: local-floor cameraRig + Collider_Floor controller teleportation
    const prevXrEnabled = renderer.xr.enabled;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    const vrBtn = root.querySelector('#ls-vr');
    let activeXrSession = null;
    const ctrlRayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]);
    const ctrlRayMat = new THREE.LineBasicMaterial({ color: 0xa899fa, transparent: true, opacity: 0.75 });
    const xrTempMat = new THREE.Matrix4();
    const xrControllers = [0, 1].map((idx) => {
      const ctrl = renderer.xr.getController(idx);
      const rayLine = new THREE.Line(ctrlRayGeo, ctrlRayMat);
      rayLine.visible = false;
      ctrl.add(rayLine);
      const onSelect = () => {
        if (!renderer.xr.isPresenting || !walkMeshes.length) return;
        xrTempMat.identity().extractRotation(ctrl.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(xrTempMat);
        const hit = raycaster.intersectObjects(walkMeshes, false)[0];
        if (hit) cameraRig.position.copy(hit.point);
      };
      ctrl.addEventListener('selectend', onSelect);
      cameraRig.add(ctrl);
      return { ctrl, rayLine, onSelect };
    });

    const onXrSessionStart = () => {
      controls.enabled = false;
      camera.clearViewOffset();
      ceiling.visible = true;
      cameraRig.position.set(0, 0, 2.5);
      xrControllers.forEach((c) => { c.rayLine.visible = true; });
      if (vrBtn) vrBtn.textContent = 'Exit VR';
    };
    const onXrSessionEnd = () => {
      activeXrSession = null;
      cameraRig.position.set(0, 0, 0);
      xrControllers.forEach((c) => { c.rayLine.visible = false; });
      ceiling.visible = state.navMode !== 'dollhouse';
      applyHudViewOffset(camera, root, window.innerWidth, window.innerHeight);
      controls.enabled = true;
      controls.update();
      if (vrBtn) vrBtn.textContent = 'Enter VR';
    };
    renderer.xr.addEventListener('sessionstart', onXrSessionStart);
    renderer.xr.addEventListener('sessionend', onXrSessionEnd);

    if (vrBtn && 'xr' in navigator && navigator.xr?.isSessionSupported) {
      navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
        if (!alive || !vrBtn) return;
        if (supported) {
          vrBtn.disabled = false;
          vrBtn.dataset.tip = 'Launch immersive-vr walkthrough (teleport on Collider_Floor)';
        } else {
          vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
        }
      }).catch(() => {
        if (alive && vrBtn) vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
      });
      vrBtn.addEventListener('click', async () => {
        if (activeXrSession) { await activeXrSession.end(); return; }
        if (!navigator.xr) return;
        try {
          activeXrSession = await navigator.xr.requestSession('immersive-vr', {
            optionalFeatures: ['local-floor', 'bounded-floor'],
          });
          await renderer.xr.setSession(activeXrSession);
        } catch {
          activeXrSession = null;
        }
      });
    } else if (vrBtn) {
      vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
    }

    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    const move = new THREE.Vector3();
    ctx = {
      scene, camera, renderer, prevLocalClipping, prevXrEnabled, cove, controls, lightmaps, clays, originals, draco,
      scenTween: null, onPointerMove, onPointerDown, onPointerUp, onKeyDown, onKeyUp, onBlur,
      xrControllers, onXrSessionStart, onXrSessionEnd, ctrlRayGeo, ctrlRayMat,
      getActiveXrSession: () => activeXrSession,
      cancelLoad: () => { alive = false; },
    };
    sm.setView({
      scene,
      camera,
      resize: (w, h) => { if (!renderer.xr.isPresenting) applyHudViewOffset(camera, root, w, h); },
      update: (dt) => {
        if (renderer.xr.isPresenting) return;
        if (state.navMode === 'wasd') {
          camera.getWorldDirection(fwd);
          fwd.y = 0;
          if (fwd.lengthSq() > 1e-6) fwd.normalize();
          compass.update(camera, fwd.x, fwd.z, state.keys);
          const fwdIn = (state.keys.has('KeyW') || state.keys.has('ArrowUp') ? 1 : 0) - (state.keys.has('KeyS') || state.keys.has('ArrowDown') ? 1 : 0) + compass.axis.forward;
          const strIn = (state.keys.has('KeyD') || state.keys.has('ArrowRight') ? 1 : 0) - (state.keys.has('KeyA') || state.keys.has('ArrowLeft') ? 1 : 0) + compass.axis.strafe;
          if (fwdIn || strIn) {
            right.crossVectors(fwd, camera.up).normalize();
            move.set(0, 0, 0).addScaledVector(fwd, fwdIn).addScaledVector(right, strIn);
            if (move.lengthSq() > 1) move.normalize();
            move.multiplyScalar(4.0 * dt);
            camera.position.add(move);
            controls.target.add(move);
            camera.position.x = THREE.MathUtils.clamp(camera.position.x, -6.5, 6.5);
            camera.position.z = THREE.MathUtils.clamp(camera.position.z, -4.5, 7.0);
          }
        }
        if (!isGliding) controls.update();
      },
    });
  },
  unmount() {
    if (!ctx) return;
    ctx.cancelLoad?.();
    ctx.draco?.dispose();
    ctx.getActiveXrSession?.()?.end?.().catch(() => {});
    if (ctx.renderer) {
      ctx.renderer.localClippingEnabled = ctx.prevLocalClipping;
      ctx.renderer.xr.removeEventListener('sessionstart', ctx.onXrSessionStart);
      ctx.renderer.xr.removeEventListener('sessionend', ctx.onXrSessionEnd);
      ctx.renderer.xr.enabled = ctx.prevXrEnabled;
    }
    ctx.xrControllers?.forEach(({ ctrl, onSelect }) => ctrl.removeEventListener('selectend', onSelect));
    ctx.ctrlRayGeo?.dispose();
    ctx.ctrlRayMat?.dispose();
    ctx.scenTween?.kill();
    gsap.killTweensOf([ctx.camera.position, ctx.controls.target, ctx.cove, ctx.scene.background]);
    ctx.renderer?.domElement?.removeEventListener('pointermove', ctx.onPointerMove);
    ctx.renderer?.domElement?.removeEventListener('pointerdown', ctx.onPointerDown);
    ctx.renderer?.domElement?.removeEventListener('pointerup', ctx.onPointerUp);
    window.removeEventListener('keydown', ctx.onKeyDown);
    window.removeEventListener('keyup', ctx.onKeyUp);
    window.removeEventListener('blur', ctx.onBlur);
    ctx.controls.dispose();
    for (const m of ctx.clays.values()) m.dispose();
    Object.values(ctx.lightmaps).forEach((t) => t.dispose());
    disposeObject(ctx.scene);
    ctx = null;
  },
};
