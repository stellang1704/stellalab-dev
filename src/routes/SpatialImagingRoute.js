import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { caseStudy, fmt } from '../core/ui.js';
import {
  DEG2RAD,
  SCAN_SECTORS,
  intrinsicsFromFov,
  rgbaReadbackToDepth,
  backProjectDepthBuffer,
  makeCalibrationPlane,
  evaluateCalibration,
  computeDepthStats,
  sampleSpectralColormap,
} from '../math/spatialImagingMath.js';

/**
 * Project 02 — Real-Time Depth-Sensor Simulation & 3D Reconstruction.
 * Depth pass writes linear optical-axis depth D = −z_view into a FloatType target
 * (WebGL cannot read DEPTH_ATTACHMENT), flips rows bottom-to-top, and back-projects
 * into OpenGL camera space (−Z fwd, +Y up) then P_world = camera.matrixWorld · P_cam.
 */
const SENSOR = { W: 320, H: 240, FOV: 60, near: 0.1, far: 120 };
const CAL_DIST = 5.0;
const LAYER_CAL = 1;
const SECTOR_LIST = Object.values(SCAN_SECTORS);
const STRIDE_LABELS = { 1: '320×240', 2: '160×120', 3: '107×80', 4: '80×60' };

const DIORAMA_CLIP_PLANES = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), 17.85),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), 17.85),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), 17.85),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), 17.85),
];

let ctx = null;

const depthMaterial = () =>
  new THREE.ShaderMaterial({
    clipping: true,
    clippingPlanes: DIORAMA_CLIP_PLANES,
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying float vDepth;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mvPosition.z;
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      varying float vDepth;
      void main() {
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0);
      }`,
    side: THREE.DoubleSide,
  });

function makePointDiscTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Architectural maquette ShaderMaterial: solid depth-occluded core + Fresnel edge glow + optional box clipping. */
function makeHologramMaterial(baseHex, rimHex, maxH = 16.0, clippingPlanes = null) {
  return new THREE.ShaderMaterial({
    clipping: Boolean(clippingPlanes),
    clippingPlanes: clippingPlanes || [],
    uniforms: {
      uBase: { value: new THREE.Color(baseHex) },
      uRim: { value: new THREE.Color(rimHex) },
      uMaxH: { value: maxH },
    },
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vHeight;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vHeight = clamp(worldPos.y / ${maxH.toFixed(1)}, 0.0, 1.0);
        vec4 mvPosition = viewMatrix * worldPos;
        vViewPos = -mvPosition.xyz;
        vNormalView = normalize(normalMatrix * normal);
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      uniform vec3 uBase;
      uniform vec3 uRim;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vHeight;
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 2.6);
        float key = max(dot(n, normalize(vec3(0.45, 0.8, 0.4))), 0.0);
        vec3 col = uBase * (0.78 + 0.32 * key);
        col = mix(col, uRim, clamp(fresnel * 0.65 + vHeight * 0.22, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
      }`,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    side: THREE.FrontSide,
  });
}

/** Unit volumetric frustum beam along -Z with smooth radial & distance fade-out. */
function createSensorFrustum(fovDeg, aspect) {
  const group = new THREE.Group();
  const hy = Math.tan((fovDeg * DEG2RAD) / 2);
  const hx = hy * aspect;
  const corners = [
    new THREE.Vector3(-hx, hy, -1),
    new THREE.Vector3(hx, hy, -1),
    new THREE.Vector3(hx, -hy, -1),
    new THREE.Vector3(-hx, -hy, -1),
  ];
  const rayPts = [];
  for (let i = 0; i < 4; i++) {
    rayPts.push(new THREE.Vector3(0, 0, 0), corners[i]);
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(rayPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.28 });
  group.add(new THREE.LineSegments(lineGeo, lineMat));

  const pyrPos = new Float32Array([
    0, 0, 0, corners[0].x, corners[0].y, -1, corners[1].x, corners[1].y, -1,
    0, 0, 0, corners[1].x, corners[1].y, -1, corners[2].x, corners[2].y, -1,
    0, 0, 0, corners[2].x, corners[2].y, -1, corners[3].x, corners[3].y, -1,
    0, 0, 0, corners[3].x, corners[3].y, -1, corners[0].x, corners[0].y, -1,
  ]);
  const pyrGeo = new THREE.BufferGeometry();
  pyrGeo.setAttribute('position', new THREE.BufferAttribute(pyrPos, 3));
  const pyrMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x38d6ff) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: /* glsl */ `
      varying float vT;
      void main() {
        vT = clamp(-position.z, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vT;
      void main() {
        float fade = pow(1.0 - vT, 1.8);
        gl_FragColor = vec4(uColor, uOpacity * fade);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Mesh(pyrGeo, pyrMat));
  return { group, lineMat, pyrMat };
}

export default {
  id: 'spatial-imaging',
  title: 'Spatial Imaging',
  mount({ root, sm }) {
    const renderer = sm.renderer;
    root.innerHTML = caseStudy({
      kicker: 'Pillar 02 // Computational Imaging & Depth Reconstruction',
      title: 'Drone Spatial Scanning & Reconstruction',
      subtitle: 'Real-time virtual depth sensor &rarr; 2D Z-depth feed &rarr; back-projected 3D point cloud across 4 holographic test dioramas.',
      controls: `
        <div class="hud-cta-row">
          <span class="hud-cta-label">Mode</span>
          <div class="row" id="si-mode"><button data-m="cal" class="on">Calibration plane</button><button data-m="scan">Diorama scan</button></div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Target</span>
          <div class="row" id="si-tilt"><button data-t="0" class="on">0° plane</button><button data-t="30">30° tilt</button></div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Scan sector</span>
          <div class="hud-cta-grid-2" id="si-sector">${SECTOR_LIST.map((s) => `<button data-s="${s.id}">${s.shortLabel}</button>`).join('')}</div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Overlays</span>
          <div class="row" id="si-overlays">
            <button id="si-wire-toggle" class="on">Ground Truth</button>
            <button id="si-pip-toggle" class="on">Z-Depth Feed</button>
          </div>
        </div>
        <div id="si-sector-info" style="display:flex;flex-direction:column;gap:3px;margin:6px 0 2px;padding-top:10px;border-top:var(--border-hairline)">
          <span id="si-sector-title" class="mono" style="color:var(--accent-secondary);font-size:11.5px">CAL // 4.0×3.0 m target at 5.0 m</span>
          <span id="si-sector-sub" class="mono" style="font-size:11px;color:var(--text-subtle)">Select a sector to scan</span>
        </div>
        <label>Drone altitude <input id="si-alt" type="range" min="1.5" max="28" step="0.5" value="1.5" /><output id="si-alt-o">1.5 m</output></label>
        <label>Gimbal pitch <input id="si-pitch" type="range" min="-90" max="30" step="1" value="0" /><output id="si-pitch-o">0°</output></label>
        <label>Gimbal yaw <input id="si-yaw" type="range" min="-180" max="180" step="1" value="0" /><output id="si-yaw-o">0°</output></label>
        <label>Scan resolution <input id="si-stride" type="range" min="1" max="4" step="1" value="1" /><output id="si-stride-o">320×240</output></label>
        <p class="muted mono" style="margin:4px 0 0;font-size:11px;color:var(--text-subtle)">Flight: <span class="hint-fine">WASD fly · Q/E altitude</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom</span></p>
        <div class="hud-section-divider">// GEOMETRIC &amp; CALIBRATION VALIDATION</div>
        <table class="metrics" id="si-metrics"></table>`,
      stages: {
        Problem: '<p>How does a camera sensor turn pixels into metric 3D geometry across diverse topologies (courtyards, rolling terrain, viaducts, oblique roofs), and how can we quantify reconstruction accuracy and occlusion shadows?</p>',
        Objective: '<p>Simulate a real-time drone-mounted depth sensor, stream a live 2D Z-depth feed alongside X-ray holographic ground truth, and measure stride-aware calibration accuracy.</p>',
        'Technical Approach': `<ul>
          <li>Depth pass: <code>D(u,v) = &minus;z_view</code> into a <code>FloatType</code> target (no DEPTH_ATTACHMENT readback), rows flipped bottom-to-top.</li>
          <li><code>x = (u&minus;cx)/fx&middot;D</code>, <code>y = &minus;(v&minus;cy)/fy&middot;D</code>, <code>z = &minus;D</code> (OpenGL &minus;Z forward, +Y up), <code>fx = fy = (H/2)/tan(FOV/2)</code>.</li>
          <li><code>P_world = camera.matrixWorld &middot; P_cam</code> with zero-allocation buffer reuse &amp; stride-aware ray sampling (1&times;&ndash;4&times;).</li>
          <li>Dual-pass ground truth: solid depth occluders for ray blocking + X-ray <code>EdgesGeometry</code> wireframe &amp; volumetric frustum cone.</li></ul>`,
        Implementation: '<p class="muted">Zero-allocation CPU readback reconstruction, 4.0 &times; 3.0 m calibration plane, 4-sector Blender Draco <code>.glb</code> holographic dioramas, rigged drone with animated rotors &amp; gimbal, volumetric frustum, and live 2D Z-Depth monitor.</p>',
        Evaluation: '<p>4.0 &times; 3.0 m target at 5.0 m (0&deg; and 30&deg;): point-to-plane RMSE (&le; 1e-4 m) and reconstructed &Delta;X/&Delta;Y vs. ground truth, bounded by stride-aware pixel footprint.</p>',
        Limitations: '<ul><li>Single-frame real-time frustum reconstruction (no multi-frame SLAM / ICP accumulation) so occlusion voids stay directly interpretable.</li><li>Synthetic depth from a virtual camera &mdash; no physical LiDAR, drone hardware, or photogrammetric <code>.las</code>/<code>.ply</code> export.</li></ul>',
      },
    });

    // Floating 2D Z-Depth Sensor Feed monitor
    const pip = document.createElement('div');
    pip.className = 'si-depth-pip';
    pip.innerHTML = `
      <div class="si-pip-head">
        <span class="si-pip-title">SENSOR // 2D Z-DEPTH</span>
        <span id="si-pip-gps" class="muted">${SCAN_SECTORS.fr.gps}</span>
        <button id="si-pip-close" class="si-pip-close" type="button" aria-label="Hide Z-Depth Feed">&times;</button>
      </div>
      <div class="si-pip-canvas-wrap">
        <canvas id="si-depth-canvas" width="160" height="120"></canvas>
      </div>
      <div class="si-pip-meta">
        <span id="si-pip-range">D: 0.0–0.0 m</span>
        <span id="si-pip-res">320×240 @ 1x</span>
      </div>
      <div class="si-pip-meta">
        <span id="si-pip-rays">0 rays</span>
        <span id="si-pip-sector">FR // ST-ÉTIENNE</span>
      </div>
      <div class="si-pip-bar" aria-hidden="true"></div>`;
    root.appendChild(pip);

    const pipCanvas = pip.querySelector('#si-depth-canvas');
    const pipCtx = pipCanvas.getContext('2d');
    const pipW = 160;
    const pipH = 120;
    const pipImg = pipCtx.createImageData(pipW, pipH);

    // ── scene ──
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d12);
    scene.fog = new THREE.FogExp2(0x0b0d12, 0.012);
    const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x20180f, 1.2);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(10, 20, 10);
    scene.add(key);
    const gridDark = new THREE.GridHelper(120, 60, 0x2a2f3a, 0x161a22);
    const gridLight = new THREE.GridHelper(120, 60, 0xc7ccd6, 0xe2e5ec);
    const grid = new THREE.Group();
    grid.add(gridDark, gridLight);
    scene.add(grid);

    const calPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 3),
      new THREE.MeshStandardMaterial({
        color: 0x162238,
        roughness: 0.85,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      }),
    );
    const calBorder = new THREE.LineSegments(
      new THREE.EdgesGeometry(calPlane.geometry),
      new THREE.LineBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.85 }),
    );
    calPlane.add(calBorder);
    calPlane.layers.set(LAYER_CAL);
    calPlane.layers.enable(0);
    calPlane.position.set(0, 1.5, 0);
    scene.add(calPlane);

    // Procedural fallback city (shown only if sector .glb has not finished loading)
    const city = new THREE.Group();
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x6c7685, roughness: 0.8 });
    const rng = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) {
      if (rng() < 0.25) continue;
      const h = 3 + rng() * 12;
      const b = new THREE.Mesh(new THREE.BoxGeometry(3.8 + rng() * 1.5, h, 3.8 + rng() * 1.5), cityMat);
      b.position.set(gx * 7, h / 2, gz * 7);
      city.add(b);
    }
    city.visible = false;
    scene.add(city);

    // Dual-pass X-ray holographic materials & Blender .glb diorama containers
    const dioramaRoot = new THREE.Group();
    dioramaRoot.visible = false;
    scene.add(dioramaRoot);
    const sectorMats = {
      plinth: makeHologramMaterial(0x0a101b, 0x264873, 2.0),
      terrain: makeHologramMaterial(0x0c1626, 0x2b6cb0, 8.0),
      water: makeHologramMaterial(0x071d33, 0x1bd7ff, 2.0),
      struct: makeHologramMaterial(0x0f1a2e, 0x38d6ff, 16.0),
      landmark: makeHologramMaterial(0x161436, 0x826df6, 16.0),
      anim: makeHologramMaterial(0x161436, 0xffb84d, 16.0, DIORAMA_CLIP_PLANES),
      edgeStruct: new THREE.LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.72 }),
      edgeLandmark: new THREE.LineBasicMaterial({ color: 0x9b8afb, transparent: true, opacity: 0.88 }),
      edgeAnim: new THREE.LineBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.9, clippingPlanes: DIORAMA_CLIP_PLANES }),
      edgeTerrain: new THREE.LineBasicMaterial({ color: 0x2b6cb0, transparent: true, opacity: 0.45 }),
      edgePlinth: new THREE.LineBasicMaterial({ color: 0x284e78, transparent: true, opacity: 0.55 }),
    };
    const scanExcluded = [calBorder];
    const gtDepthOccluders = [];
    const gtVisuals = [];
    const sectorGroups = new Map();
    const sectorMixers = new Map();
    const glbRotors = [];
    let glbGimbalYaw = null;
    let glbGimbalPitch = null;

    // Drone → gimbal (yaw, pitch) → sensor camera + volumetric frustum cone
    const drone = new THREE.Group();
    const procDrone = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), new THREE.MeshStandardMaterial({ color: 0x222831, metalness: 0.3 }));
    procDrone.add(body);
    for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0x38d6ff }));
      r.position.set(x, 0.07, z);
      procDrone.add(r);
    }
    drone.add(procDrone);
    const yawNode = new THREE.Object3D();
    const pitchNode = new THREE.Object3D();
    drone.add(yawNode);
    yawNode.add(pitchNode);
    const sensor = new THREE.PerspectiveCamera(SENSOR.FOV, SENSOR.W / SENSOR.H, SENSOR.near, SENSOR.far);
    pitchNode.add(sensor);
    const frustum = createSensorFrustum(SENSOR.FOV, SENSOR.W / SENSOR.H);
    frustum.group.scale.setScalar(5.0);
    sensor.add(frustum.group);
    scene.add(drone);

    // Pre-allocated point cloud & depth buffers (zero per-frame allocations)
    const K = intrinsicsFromFov(SENSOR.FOV, SENSOR.W, SENSOR.H);
    const maxPts = SENSOR.W * SENSOR.H;
    const depthBuf = new Float32Array(maxPts);
    const ptBuf = new Float32Array(maxPts * 3);
    const colBuf = new Float32Array(maxPts * 3);
    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute('position', new THREE.BufferAttribute(ptBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setAttribute('color', new THREE.BufferAttribute(colBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setDrawRange(0, 0);
    const discTex = makePointDiscTexture();
    const cloudMat = new THREE.PointsMaterial({
      size: 0.11,
      map: discTex,
      alphaTest: 0.05,
      transparent: true,
      vertexColors: true,
      sizeAttenuation: true,
    });
    const cloud = new THREE.Points(cloudGeo, cloudMat);
    cloud.renderOrder = 3;
    cloud.frustumCulled = false;
    scene.add(cloud);

    const hasFloatRT = renderer.capabilities.isWebGL2 || renderer.extensions.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(SENSOR.W, SENSOR.H, {
      type: hasFloatRT ? THREE.FloatType : THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    const dMat = depthMaterial();
    const rgba = new Float32Array(maxPts * 4);

    const state = {
      mode: 'cal',
      sector: 'fi',
      tilt: 0,
      alt: 1.5,
      pitch: 0,
      yaw: 0,
      stride: 1,
      showGroundTruth: true,
      showPip: true,
      calib: {},
      keys: new Set(),
      lastCount: 0,
    };

    const altSlider = root.querySelector('#si-alt');
    const altOut = root.querySelector('#si-alt-o');
    const pitchSlider = root.querySelector('#si-pitch');
    const yawSlider = root.querySelector('#si-yaw');
    const pitchOut = root.querySelector('#si-pitch-o');
    const yawOut = root.querySelector('#si-yaw-o');
    const strideSlider = root.querySelector('#si-stride');
    const strideOut = root.querySelector('#si-stride-o');

    const applyGimbal = () => {
      yawNode.rotation.y = state.yaw * DEG2RAD;
      pitchNode.rotation.x = state.pitch * DEG2RAD;
      if (glbGimbalYaw) glbGimbalYaw.rotation.y = yawNode.rotation.y;
      if (glbGimbalPitch) glbGimbalPitch.rotation.x = pitchNode.rotation.x;
    };

    const syncControlsUI = () => {
      state.alt = drone.position.y;
      altSlider.value = state.alt.toFixed(1);
      altOut.textContent = `${state.alt.toFixed(1)} m`;
      pitchSlider.value = Math.round(state.pitch);
      yawSlider.value = Math.round(state.yaw);
      pitchOut.textContent = `${Math.round(state.pitch)}°`;
      yawOut.textContent = `${Math.round(state.yaw)}°`;
      strideSlider.value = state.stride;
      strideOut.textContent = STRIDE_LABELS[state.stride];
      applyGimbal();
    };

    const setCalibrationPose = () => {
      drone.position.set(0, 1.5, CAL_DIST);
      drone.rotation.set(0, 0, 0);
      yawNode.position.set(0, 0, 0);
      pitchNode.position.set(0, 0, 0);
      state.alt = 1.5;
      state.pitch = 0;
      state.yaw = 0;
      syncControlsUI();
    };

    const drawPipMonitor = (stats) => {
      if (!state.showPip) return;
      const span = Math.max(stats.maxDepth - stats.minDepth, 0.25);
      const data = pipImg.data;
      const rgbTmp = [0, 0, 0];
      for (let py = 0; py < pipH; py++) {
        const sy = py * 2;
        for (let px = 0; px < pipW; px++) {
          const d = depthBuf[sy * SENSOR.W + px * 2];
          const off = (py * pipW + px) * 4;
          if (!(d > 0) || d > SENSOR.far * 0.99) {
            data[off] = 8;
            data[off + 1] = 11;
            data[off + 2] = 18;
            data[off + 3] = 255;
          } else {
            const norm = 1.0 - Math.min(Math.max((d - stats.minDepth) / span, 0), 1);
            sampleSpectralColormap(norm, rgbTmp, 0);
            data[off] = (rgbTmp[0] * 255) | 0;
            data[off + 1] = (rgbTmp[1] * 255) | 0;
            data[off + 2] = (rgbTmp[2] * 255) | 0;
            data[off + 3] = 255;
          }
        }
      }
      pipCtx.putImageData(pipImg, 0, 0);
      // Crisp center reticle
      pipCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      pipCtx.lineWidth = 1;
      pipCtx.beginPath();
      pipCtx.moveTo(pipW / 2 - 8, pipH / 2);
      pipCtx.lineTo(pipW / 2 + 8, pipH / 2);
      pipCtx.moveTo(pipW / 2, pipH / 2 - 8);
      pipCtx.lineTo(pipW / 2, pipH / 2 + 8);
      pipCtx.stroke();

      const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fr;
      pip.querySelector('#si-pip-gps').textContent = meta.gps;
      pip.querySelector('#si-pip-sector').textContent = state.mode === 'cal' ? 'CAL // 4×3M PLANE' : meta.code;
      pip.querySelector('#si-pip-range').textContent = `D: ${stats.minDepth.toFixed(1)}–${stats.maxDepth.toFixed(1)} m`;
      pip.querySelector('#si-pip-res').textContent = `${STRIDE_LABELS[state.stride]} @ ${state.stride}x`;
      pip.querySelector('#si-pip-rays').textContent = `${stats.validCount.toLocaleString()} rays`;
    };

    /** Depth pass → readback → back-projection. Zero per-frame allocations. */
    const scan = () => {
      drone.updateMatrixWorld(true);
      sensor.layers.set(state.mode === 'cal' ? LAYER_CAL : 0);
      frustum.group.scale.setScalar(state.mode === 'cal' ? 5.0 : 18.0);
      cloudMat.size = (state.mode === 'cal' ? 0.06 : 0.12) * Math.pow(state.stride, 0.75);

      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      const prevFog = scene.fog;
      const hidden = [cloud, frustum.group, drone, grid, ...scanExcluded];
      const prevVis = hidden.map((o) => o.visible);
      hidden.forEach((o) => (o.visible = false));
      const prevGt = gtDepthOccluders.map((o) => o.visible);
      gtDepthOccluders.forEach((o) => (o.visible = true));

      scene.overrideMaterial = dMat;
      scene.background = null;
      scene.fog = null;
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, sensor);
      renderer.readRenderTargetPixels(rt, 0, 0, SENSOR.W, SENSOR.H, rgba);
      renderer.setRenderTarget(null);
      renderer.setClearColor(prevClear, prevAlpha);
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      scene.fog = prevFog;
      hidden.forEach((o, i) => (o.visible = prevVis[i]));
      gtDepthOccluders.forEach((o, i) => (o.visible = prevGt[i]));

      rgbaReadbackToDepth(rgba, SENSOR.W, SENSOR.H, 0, depthBuf);
      const { count } = backProjectDepthBuffer(depthBuf, K, sensor.matrixWorld.elements, {
        stride: state.stride,
        maxDepth: SENSOR.far * 0.99,
        out: ptBuf,
      });
      const maxH = state.mode === 'cal' ? 3.5 : 16.5;
      for (let i = 0; i < count; i++) {
        sampleSpectralColormap(ptBuf[i * 3 + 1] / maxH, colBuf, i * 3);
      }
      cloudGeo.setDrawRange(0, count);
      cloudGeo.attributes.position.needsUpdate = true;
      cloudGeo.attributes.color.needsUpdate = true;
      state.lastCount = count;

      const stats = computeDepthStats(depthBuf, SENSOR.far * 0.99);
      drawPipMonitor(stats);
      return { count };
    };

    const calibrate = (tiltDeg) => {
      state.tilt = tiltDeg;
      calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
      calPlane.position.set(0, 1.5, 0);
      calPlane.updateMatrixWorld(true);
      setCalibrationPose();
      const { count } = scan();
      const plane = makeCalibrationPlane({ width: 4, height: 3, center: [0, 1.5, 0], tiltDeg });
      const ev = evaluateCalibration(ptBuf, count, plane, K, CAL_DIST, state.stride);
      state.calib[tiltDeg] = ev;
      return ev;
    };

    const renderMetrics = () => {
      const row = (t) => {
        const e = state.calib[t];
        if (!e) return '';
        const tol = 2 * e.footprint;
        const cls = (v, th) => (v <= th ? 'pass' : 'fail');
        return `<tr><td colspan="2" class="muted">${t}° plane · ${e.count} pts · ${e.stride ?? 1}x · footprint ${fmt(e.footprint, 4)} m</td></tr>
          <tr><td>point-to-plane RMSE</td><td class="${cls(e.rmse, 1e-4)}">${fmt(e.rmse)} m</td></tr>
          <tr><td>ΔX (truth 4.0 m)</td><td class="${cls(e.errX, tol)}">${fmt(e.dX)} m</td></tr>
          <tr><td>ΔY (truth 3.0 m)</td><td class="${cls(e.errY, tol)}">${fmt(e.dY)} m</td></tr>`;
      };
      document.getElementById('si-metrics').innerHTML = row(0) + row(30);
      setRouteMetrics('spatial-imaging', {
        intrinsics: K,
        convention: 'OpenGL -Z forward, +Y up',
        calibration: state.calib[0],
        calibrationTilt30: state.calib[30],
        mode: state.mode,
        sector: state.sector,
        stride: state.stride,
      });
    };

    // Mount calibration validation (0° and 30° at stride = 1)
    calibrate(30);
    calibrate(0);
    renderMetrics();

    // ── camera & controls ──
    const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);
    camera.position.set(-9, 6, 11);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, 2);
    controls.enableDamping = true;

    const killTransitionTweens = () => {
      gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
    };

    const syncGroundTruthVisibility = () => {
      for (const o of gtVisuals) o.visible = state.showGroundTruth;
    };

    const syncSectorVisibility = () => {
      const inScan = state.mode === 'scan';
      calPlane.visible = !inScan;
      const hasActiveGlb = sectorGroups.has(state.sector);
      dioramaRoot.visible = inScan && hasActiveGlb;
      city.visible = inScan && !hasActiveGlb;
      for (const [id, grp] of sectorGroups) grp.visible = id === state.sector;
      syncGroundTruthVisibility();
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === state.mode));
      root.querySelectorAll('#si-tilt button').forEach((x) => x.classList.toggle('on', !inScan && +x.dataset.t === state.tilt));
      root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', inScan && x.dataset.s === state.sector));
      const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fr;
      root.querySelector('#si-sector-title').textContent = inScan ? `${meta.code} · ${meta.gps}` : 'CAL // 4.0×3.0 m target at 5.0 m';
      root.querySelector('#si-sector-sub').textContent = inScan ? meta.regime : 'Select a sector to scan';
    };

    const transitionToCal = (tiltDeg) => {
      state.tilt = tiltDeg;
      state.mode = 'cal';
      syncSectorVisibility();
      killTransitionTweens();
      calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
      gsap.to(drone.position, { x: 0, y: 1.5, z: CAL_DIST, duration: 0.75, ease: 'power2.inOut' });
      gsap.to(camera.position, { x: -9, y: 6, z: 11, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(controls.target, { x: 0, y: 1.5, z: 2, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(state, {
        pitch: 0,
        yaw: 0,
        duration: 0.75,
        ease: 'power2.inOut',
        onUpdate: syncControlsUI,
        onComplete: () => {
          calibrate(tiltDeg);
          renderMetrics();
        },
      });
    };

    const layerRules = [
      { prefix: 'Plinth_', mat: sectorMats.plinth, edgeMat: sectorMats.edgePlinth, angle: 22, occlude: false },
      { prefix: 'Terrain_', mat: sectorMats.terrain, edgeMat: sectorMats.edgeTerrain, angle: 12, occlude: true },
      { prefix: 'Water_', mat: sectorMats.water, edgeMat: sectorMats.edgeTerrain, angle: 22, occlude: true },
      { prefix: 'Anim_', mat: sectorMats.anim, edgeMat: sectorMats.edgeAnim, angle: 22, occlude: true },
      { prefix: 'Landmark_', mat: sectorMats.landmark, edgeMat: sectorMats.edgeLandmark, angle: 22, occlude: true },
      { prefix: 'Util_', mat: sectorMats.landmark, edgeMat: sectorMats.edgeLandmark, angle: 22, occlude: true },
    ];
    const defaultLayerRule = { mat: sectorMats.struct, edgeMat: sectorMats.edgeStruct, angle: 22, occlude: true };

    const applyHologramGroundTruth = (group) => {
      const meshes = [];
      group.traverse((c) => { if (c.isMesh) meshes.push(c); });
      for (const m of meshes) {
        const name = m.name;
        const matName = m.material?.name || '';
        if (name.startsWith('Callout_')) {
          m.visible = false;
          continue;
        }
        const rule = layerRules.find((r) => name.startsWith(r.prefix) || matName.startsWith(r.prefix)) || defaultLayerRule;
        m.material = rule.mat;
        (rule.occlude ? gtDepthOccluders : scanExcluded).push(m);
        gtVisuals.push(m);

        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, rule.angle), rule.edgeMat);
        m.add(edges);
        scanExcluded.push(edges);
        gtVisuals.push(edges);
      }
    };

    // Load drone.glb & 4-sector .glb dioramas from public/models/spatial/
    let alive = true;
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(draco);

    gltfLoader.load(
      '/models/spatial/drone.glb',
      (gltf) => {
        if (!alive) { disposeObject(gltf.scene); return; }
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.45, metalness: 0.35 });
        const rotorMat = new THREE.MeshStandardMaterial({ color: 0x38d6ff, roughness: 0.3, metalness: 0.2 });
        const gimbalMat = new THREE.MeshStandardMaterial({ color: 0x826df6, roughness: 0.35, metalness: 0.3 });
        gltf.scene.traverse((c) => {
          if (!c.isMesh) return;
          if (c.name.startsWith('Rotor_')) {
            c.material = rotorMat;
            glbRotors.push(c);
          } else if (c.name.startsWith('Gimbal_')) {
            c.material = gimbalMat;
          } else {
            c.material = bodyMat;
          }
        });
        glbGimbalYaw = gltf.scene.getObjectByName('Gimbal_Yaw') || null;
        glbGimbalPitch = gltf.scene.getObjectByName('Gimbal_Pitch') || null;
        if (glbGimbalYaw) yawNode.position.copy(glbGimbalYaw.position);
        if (glbGimbalPitch) pitchNode.position.copy(glbGimbalPitch.position);
        applyGimbal();
        procDrone.visible = false;
        drone.add(gltf.scene);
      },
      undefined,
      () => {},
    );

    for (const meta of SECTOR_LIST) {
      gltfLoader.load(
        meta.url,
        (gltf) => {
          if (!alive) { disposeObject(gltf.scene); return; }
          applyHologramGroundTruth(gltf.scene);
          if (gltf.animations?.length) {
            const mixer = new THREE.AnimationMixer(gltf.scene);
            for (const clip of gltf.animations) mixer.clipAction(clip).play();
            sectorMixers.set(meta.id, mixer);
          }
          sectorGroups.set(meta.id, gltf.scene);
          dioramaRoot.add(gltf.scene);
          syncSectorVisibility();
          if (state.mode === 'scan' && state.sector === meta.id) scan();
        },
        undefined,
        () => {},
      );
    }

    const activateScanSector = (sectorId, animateCam = true, runScan = true) => {
      const meta = SCAN_SECTORS[sectorId] || SCAN_SECTORS.fr;
      state.sector = meta.id;
      state.mode = 'scan';
      if (glbGimbalYaw) yawNode.position.copy(glbGimbalYaw.position);
      if (glbGimbalPitch) pitchNode.position.copy(glbGimbalPitch.position);
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === 'scan'));
      root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', x.dataset.s === meta.id));
      syncSectorVisibility();
      if (animateCam) {
        const dp = meta.defaultDronePose;
        killTransitionTweens();
        gsap.to(drone.position, {
          x: dp.x, y: dp.y, z: dp.z, duration: 1.15, ease: 'power2.inOut',
          onUpdate: () => { syncControlsUI(); scan(); },
          onComplete: scan,
        });
        gsap.to(state, { pitch: dp.pitch, yaw: dp.yaw, duration: 1.0, ease: 'power2.inOut', onUpdate: syncControlsUI });
        gsap.to(camera.position, { x: meta.camPose.pos[0], y: meta.camPose.pos[1], z: meta.camPose.pos[2], duration: 1.15, ease: 'power2.inOut' });
        gsap.to(controls.target, { x: meta.camPose.target[0], y: meta.camPose.target[1], z: meta.camPose.target[2], duration: 1.15, ease: 'power2.inOut' });
      }
      if (runScan) scan();
    };

    root.querySelector('#si-tilt').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const tiltDeg = +b.dataset.t;
      const wasScan = state.mode === 'scan';
      if (wasScan) {
        transitionToCal(tiltDeg);
      } else {
        calibrate(tiltDeg);
        syncSectorVisibility();
        renderMetrics();
      }
    });

    root.querySelector('#si-overlays').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'si-wire-toggle') {
        state.showGroundTruth = !state.showGroundTruth;
        b.classList.toggle('on', state.showGroundTruth);
        syncGroundTruthVisibility();
      } else if (b.id === 'si-pip-toggle') {
        state.showPip = !state.showPip;
        b.classList.toggle('on', state.showPip);
        pip.classList.toggle('is-hidden', !state.showPip);
        if (state.showPip) drawPipMonitor(computeDepthStats(depthBuf, SENSOR.far * 0.99));
      }
    });

    pip.querySelector('#si-pip-close').addEventListener('click', () => {
      state.showPip = false;
      pip.classList.add('is-hidden');
      root.querySelector('#si-pip-toggle').classList.remove('on');
    });

    root.querySelector('#si-sector').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      activateScanSector(b.dataset.s, true);
    });

    root.querySelector('#si-mode').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x === b));
      if (b.dataset.m === 'cal') {
        transitionToCal(state.tilt);
      } else {
        activateScanSector(state.sector, true);
      }
    });

    const applyScanInput = () => {
      if (state.mode === 'cal') activateScanSector(state.sector, false, false);
      syncControlsUI();
      scan();
    };

    altSlider.addEventListener('input', (e) => {
      killTransitionTweens();
      drone.position.y = +e.target.value;
      applyScanInput();
    });

    for (const id of ['pitch', 'yaw']) {
      root.querySelector(`#si-${id}`).addEventListener('input', (e) => {
        gsap.killTweensOf(state);
        state[id] = +e.target.value;
        applyScanInput();
      });
    }

    strideSlider.addEventListener('input', (e) => {
      state.stride = +e.target.value;
      syncControlsUI();
      if (state.mode === 'cal') {
        calibrate(state.tilt);
        renderMetrics();
      } else {
        scan();
      }
    });

    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      e.type === 'keydown' ? state.keys.add(e.code) : state.keys.delete(e.code);
    };
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      const bg = dark ? 0x060912 : 0xf2f3f6;
      scene.background.setHex(bg);
      scene.fog.color.setHex(bg);
      gridDark.visible = dark;
      gridLight.visible = !dark;
      cityMat.color.setHex(dark ? 0x6c7685 : 0xc6ccd6);
      sectorMats.plinth.uniforms.uBase.value.setHex(dark ? 0x0a101b : 0xd5dbe5);
      sectorMats.plinth.uniforms.uRim.value.setHex(dark ? 0x264873 : 0x64748b);
      sectorMats.terrain.uniforms.uBase.value.setHex(dark ? 0x0c1626 : 0xe3e7ef);
      sectorMats.terrain.uniforms.uRim.value.setHex(dark ? 0x2b6cb0 : 0x475569);
      sectorMats.water.uniforms.uBase.value.setHex(dark ? 0x071d33 : 0xc3d9ec);
      sectorMats.water.uniforms.uRim.value.setHex(dark ? 0x1bd7ff : 0x2563eb);
      sectorMats.struct.uniforms.uBase.value.setHex(dark ? 0x0f1a2e : 0xeff2f7);
      sectorMats.struct.uniforms.uRim.value.setHex(dark ? 0x38d6ff : 0x475569);
      sectorMats.landmark.uniforms.uBase.value.setHex(dark ? 0x161436 : 0xe4e0f9);
      sectorMats.landmark.uniforms.uRim.value.setHex(dark ? 0x826df6 : 0x6346e8);
      sectorMats.anim.uniforms.uBase.value.setHex(dark ? 0x161436 : 0xf6ebd6);
      sectorMats.anim.uniforms.uRim.value.setHex(dark ? 0xffb84d : 0xd97706);
      sectorMats.edgeStruct.color.setHex(dark ? 0x38d6ff : 0x64748b);
      sectorMats.edgeLandmark.color.setHex(dark ? 0x9b8afb : 0x6346e8);
      sectorMats.edgeAnim.color.setHex(dark ? 0xffb84d : 0xb45309);
      sectorMats.edgeTerrain.color.setHex(dark ? 0x2b6cb0 : 0x94a3b8);
      sectorMats.edgePlinth.color.setHex(dark ? 0x284e78 : 0x94a3b8);
      cloudMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      cloudMat.depthWrite = !dark;
      cloudMat.needsUpdate = true;
      frustum.lineMat.color.setHex(dark ? 0x38d6ff : 0x6346e8);
      frustum.pyrMat.uniforms.uColor.value.setHex(dark ? 0x38d6ff : 0x6346e8);
      frustum.pyrMat.uniforms.uOpacity.value = dark ? 0.26 : 0.22;
      frustum.pyrMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      calPlane.material.color.setHex(dark ? 0x162238 : 0xe4e8f0);
      calBorder.material.color.setHex(dark ? 0x826df6 : 0x6346e8);
      hemi.color.setHex(dark ? 0xbfd6ff : 0xffffff);
      hemi.groundColor.setHex(dark ? 0x20180f : 0xcbd0db);
      hemi.intensity = dark ? 1.2 : 1.5;
    };
    syncSceneTheme(getTheme());
    const offTheme = onThemeChange(syncSceneTheme);

    ctx = {
      scene, controls, rt, dMat, discTex, onKey, offTheme, drone, camera, calPlane, state,
      draco, sectorMixers, disposeAlive: () => { alive = false; },
    };

    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    let animScanTimer = 0;
    sm.setView({
      scene,
      camera,
      update(dt) {
        controls.update();
        for (const r of glbRotors) r.rotation.y += dt * 22;
        if (state.mode !== 'scan') return;
        const activeMixer = sectorMixers.get(state.sector);
        if (activeMixer) {
          activeMixer.update(dt);
          animScanTimer += dt;
        }
        const v = 9 * dt;
        const k = state.keys;
        let moved = false;
        fwd.set(-Math.sin(state.yaw * DEG2RAD), 0, -Math.cos(state.yaw * DEG2RAD));
        right.set(-fwd.z, 0, fwd.x);
        if (k.has('KeyW')) { drone.position.addScaledVector(fwd, v); moved = true; }
        if (k.has('KeyS')) { drone.position.addScaledVector(fwd, -v); moved = true; }
        if (k.has('KeyD')) { drone.position.addScaledVector(right, v); moved = true; }
        if (k.has('KeyA')) { drone.position.addScaledVector(right, -v); moved = true; }
        if (k.has('KeyE')) { drone.position.y = Math.min(28, drone.position.y + v); moved = true; }
        if (k.has('KeyQ')) { drone.position.y = Math.max(1.5, drone.position.y - v); moved = true; }
        if (moved) {
          syncControlsUI();
          animScanTimer = 0;
          scan();
        } else if (activeMixer && animScanTimer >= 0.08) {
          animScanTimer = 0;
          scan();
        }
      },
    });
  },
  unmount() {
    if (!ctx) return;
    ctx.disposeAlive?.();
    for (const m of ctx.sectorMixers?.values() || []) m.stopAllAction();
    ctx.sectorMixers?.clear();
    ctx.draco?.dispose();
    ctx.offTheme?.();
    gsap.killTweensOf([ctx.drone.position, ctx.camera.position, ctx.controls.target, ctx.calPlane.rotation, ctx.state]);
    removeEventListener('keydown', ctx.onKey);
    removeEventListener('keyup', ctx.onKey);
    ctx.controls.dispose();
    ctx.rt.dispose();
    ctx.dMat.dispose();
    ctx.discTex?.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
