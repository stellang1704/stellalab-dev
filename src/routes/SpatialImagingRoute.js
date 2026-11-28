import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../core/assets.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset, caseStudy, fmt } from '../core/ui.js';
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
const CAL_CENTER_Y = 1.85; // Lifts 4x3 m target bottom edge to y=0.35 m above world grid (prevents Z-fighting)
const LAYER_CAL = 1;
const SECTOR_LIST = Object.values(SCAN_SECTORS);
const RES_PRESETS = [
  { w: 160, h: 120, stride: 2, label: '160×120' },
  { w: 320, h: 240, stride: 1, label: '320×240' },
  { w: 640, h: 480, stride: 1, label: '640×480' },
  { w: 960, h: 720, stride: 1, label: '960×720' },
  { w: 1280, h: 960, stride: 1, label: '1280×960' },
];

function assessResolutionRisk(preset, { lastScanMs, hasFloatRT, renderer }) {
  if (preset.w < 640) return null;
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
  const mem = typeof navigator !== 'undefined' ? (navigator.deviceMemory || 8) : 8;
  const isCompact = typeof window !== 'undefined' && (window.innerWidth <= 900 || window.innerHeight > window.innerWidth);
  const maxTex = renderer?.capabilities?.maxTextureSize || 4096;
  const lowSpec = isCompact || !hasFloatRT || cores <= 4 || mem <= 4 || maxTex < 4096 || lastScanMs > 28;
  if (preset.w < 960 && !lowSpec) return null;
  const ptsK = Math.round((preset.w * preset.h) / 1000);
  return `${preset.label} reconstructs ~${ptsK.toLocaleString()}k points per scan via FloatType GPU readback and may cause frame drops or lag on this device.`;
}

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

/** Custom hot-core + soft-halo point cloud shader (glows in Dark Diorama mode, crisp dots in Cal/Light). */
function makePointCloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uSize: { value: 0.085 },
      uScale: { value: 450.0 },
      uOpacity: { value: 0.95 },
      uGlow: { value: 0.0 },
      uInk: { value: 0.0 },
      uTint: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform float uSize;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(uSize * (uScale / max(-mvPosition.z, 0.2)), 1.5, 54.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uGlow;
      uniform float uInk;
      uniform vec3 uTint;
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(uv, uv);
        if (r2 > 1.0) discard;
        if (uGlow > 0.5) {
          float core = exp(-r2 * 18.0);
          float halo = exp(-r2 * 3.8);
          vec3 col = mix(vColor * 1.15, vColor * 1.55 + vec3(0.22), core * 0.68);
          float alpha = (halo * 0.42 + core * 0.52) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        } else if (uInk > 0.5) {
          float disc = 1.0 - smoothstep(0.62, 1.0, r2);
          vec3 inkCol = pow(clamp(vColor, 0.0, 1.0), vec3(1.85)) * 0.78;
          vec3 col = mix(inkCol, inkCol * 0.42, smoothstep(0.42, 0.92, r2));
          gl_FragColor = vec4(col, disc * uOpacity);
        } else {
          float disc = 1.0 - smoothstep(0.55, 1.0, r2);
          gl_FragColor = vec4(vColor * uTint, disc * uOpacity);
        }
        #include <colorspace_fragment>
      }
    `,
  });
}

/** External CAD-style callout sprite placed above the calibration board so point clouds never obscure it. */
function makeCalibrationCalloutSprite() {
  const w = 512;
  const h = 72;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12, 18, 30, 0.9)';
  g.beginPath();
  if (typeof g.roundRect === 'function') {
    g.roundRect(4, 4, w - 8, h - 8, 12);
  } else {
    g.rect(4, 4, w - 8, h - 8);
  }
  g.fill();
  g.strokeStyle = 'rgba(56, 214, 255, 0.72)';
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = '#e2e8f0';
  g.font = '600 20px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('CAL TARGET  4.0 × 3.0 m  ·  5.0 m', w / 2, h / 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.55, 0.36, 1);
  sprite.renderOrder = 6;
  return { sprite, tex };
}

function makeRotorBlurTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  const cx = s / 2;
  const grad = g.createRadialGradient(cx, cx, 8, cx, cx, cx - 2);
  grad.addColorStop(0.0, 'rgba(56, 214, 255, 0.0)');
  grad.addColorStop(0.18, 'rgba(180, 225, 255, 0.14)');
  grad.addColorStop(0.68, 'rgba(160, 200, 235, 0.10)');
  grad.addColorStop(0.92, 'rgba(56, 214, 255, 0.12)');
  grad.addColorStop(1.0, 'rgba(56, 214, 255, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Radial-faded anti-aliased world floor grid (matches Pillar 03 style). */
function createFloorGrid() {
  const geo = new THREE.PlaneGeometry(104, 104);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColorMinor: { value: new THREE.Color(0x263147) },
      uColorMajor: { value: new THREE.Color(0x41537a) },
      uOpacity: { value: 0.65 },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vXZ;
      uniform vec3 uColorMinor;
      uniform vec3 uColorMajor;
      uniform float uOpacity;
      float gridFactor(vec2 coord, float stepSize) {
        vec2 p = coord / stepSize;
        vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float minor = gridFactor(vXZ, 1.0);
        float major = gridFactor(vXZ, 4.0);
        // Keep full opacity past the ±17.85 m diorama corners (~25.2 m radius).
        float radial = smoothstep(50.0, 26.0, length(vXZ));
        float line = max(minor * 0.55, major);
        float alpha = line * radial * uOpacity;
        if (alpha < 0.004) discard;
        vec3 col = mix(uColorMinor, uColorMajor, major);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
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
      varying vec2 vDir;
      void main() {
        vT = clamp(-position.z, 0.0, 1.0);
        vDir = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vT;
      varying vec2 vDir;
      void main() {
        float fade = pow(1.0 - vT, 1.65);
        float angle = atan(vDir.y, vDir.x);
        float rays = 0.72 + 0.28 * sin(angle * 14.0);
        float core = mix(1.45, 0.85, vT);
        gl_FragColor = vec4(uColor * core, uOpacity * fade * rays);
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
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    root.innerHTML = caseStudy({
      kicker: 'Pillar 02 // Computational Imaging & Depth Reconstruction',
      title: 'Drone Spatial Scanning & Reconstruction',
      subtitle: 'Real-time virtual depth sensor &rarr; 2D Z-depth feed &rarr; back-projected 3D point cloud across 4 holographic test dioramas.',
      controls: `
        <div class="hud-cta-row">
          <span class="hud-cta-label">Mode</span>
          <div class="row" id="si-mode"><button data-m="cal" class="on" data-tip="4.0 × 3.0 m planar target for RMSE &amp; span check">Calibration plane</button><button data-m="scan" data-tip="Flyable 4-sector holographic urban dioramas">Diorama scan</button></div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Target</span>
          <div class="row" id="si-tilt"><button data-t="0" class="on" data-tip="Fronto-parallel calibration plane at 5.0 m">0° plane</button><button data-t="30" data-tip="30° yaw-tilted calibration plane at 5.0 m">30° tilt</button></div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Scan sector</span>
          <div class="hud-cta-grid-2" id="si-sector">${SECTOR_LIST.map((s) => `<button data-s="${s.id}" data-tip="${s.code} — ${s.regime}">${s.shortLabel}</button>`).join('')}</div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Overlays</span>
          <div class="row" id="si-overlays">
            <button id="si-wire-toggle" class="on" data-tip="Toggle X-ray holographic wireframe ground truth">Ground Truth</button>
            <button id="si-pip-toggle" class="on" data-tip="Toggle live 2D Z-depth sensor monitor">Z-Depth Feed</button>
          </div>
        </div>
        <div id="si-sector-info" style="display:flex;flex-direction:column;gap:3px;margin:6px 0 2px;padding-top:10px;border-top:var(--border-hairline)">
          <span id="si-sector-title" class="mono" style="color:var(--accent-secondary);font-size:11.5px">CAL // 4.0×3.0 m target at 5.0 m</span>
          <span id="si-sector-sub" class="mono" style="font-size:11px;color:var(--text-subtle)">Select a sector to scan</span>
        </div>
        <label>Drone altitude <input id="si-alt" type="range" min="1.5" max="28" step="0.5" value="1.5" /><output id="si-alt-o">1.5 m</output></label>
        <label>Gimbal pitch <input id="si-pitch" type="range" min="-90" max="30" step="1" value="0" /><output id="si-pitch-o">0°</output></label>
        <label>Gimbal yaw <input id="si-yaw" type="range" min="-180" max="180" step="1" value="0" /><output id="si-yaw-o">0°</output></label>
        <label>Scan resolution <input id="si-stride" type="range" min="0" max="4" step="1" value="1" /><output id="si-stride-o">320×240</output></label>
        <p class="muted mono" style="margin:4px 0 0;font-size:11px;color:var(--text-subtle)">Controls: <span class="hint-fine">Drag: orbit · Right-drag: pan · Scroll: zoom · WASD/QE: fly</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom</span></p>
        <div class="hud-section-divider">// GEOMETRIC &amp; CALIBRATION VALIDATION</div>
        <table class="metrics" id="si-metrics"></table>`,
      stages: {
        Problem: '<p>How does a camera sensor turn pixels into metric 3D geometry across diverse topologies (courtyards, rolling terrain, viaducts, oblique roofs), and how can we quantify reconstruction accuracy and occlusion shadows?</p>',
        Objective: '<p>Simulate a real-time drone-mounted depth sensor, stream a live 2D Z-depth feed alongside X-ray holographic ground truth, and measure resolution- and stride-aware calibration accuracy.</p>',
        'Technical Approach': `<ul>
          <li>Depth pass: <code>D(u,v) = &minus;z_view</code> into a <code>FloatType</code> target (no DEPTH_ATTACHMENT readback), rows flipped bottom-to-top.</li>
          <li><code>x = (u+0.5&minus;cx)/fx&middot;D</code>, <code>y = &minus;(v+0.5&minus;cy)/fy&middot;D</code>, <code>z = &minus;D</code> (OpenGL &minus;Z forward, +Y up), <code>fx = fy = (H/2)/tan(FOV/2)</code>, <code>(cx, cy) = (W/2, H/2)</code> on the centered virtual sensor.</li>
          <li><code>P_world = camera.matrixWorld &middot; P_cam</code> across 5 resolution tiers (<code>160&times;120</code> to <code>1280&times;960</code>) with hardware-risk guard &amp; buffer reuse.</li>
          <li>Dual-pass ground truth: solid depth occluders + X-ray <code>EdgesGeometry</code> wireframe, 4-plane box-clipped <code>Anim_*</code> vehicles, and theme-adaptive HDR Bloom / deep-ink point shaders.</li></ul>`,
        Implementation: '<p class="muted">Preallocated CPU readback buffers, 4.0 &times; 3.0 m elevated calibration plane, 4-sector Blender Draco <code>.glb</code> holographic dioramas with <code>Anim_*</code> traffic, sculpted multi-material <code>drone.glb</code> (motion-blur rotors, studio IBL, lens-aligned frustum), and live 2D Z-Depth monitor.</p>',
        Evaluation: '<p>4.0 &times; 3.0 m target at 5.0 m (0&deg; and 30&deg;): point-to-plane RMSE (&le; 1e-4 m) checks projection invertibility under idealized noise-free <code>FloatType</code> depth, and reconstructed &Delta;X/&Delta;Y vs. ground truth bounded by stride-aware pixel footprint.</p>',
        Limitations: '<ul><li>Single-frame real-time frustum reconstruction (no multi-frame SLAM / ICP accumulation) so occlusion voids stay directly interpretable.</li><li>Synthetic depth from a virtual camera &mdash; no physical LiDAR, drone hardware, or photogrammetric <code>.las</code>/<code>.ply</code> export.</li></ul>',
      },
    });

    // Floating 2D Z-Depth Sensor Feed monitor
    const pip = document.createElement('div');
    pip.className = 'si-depth-pip';
    pip.innerHTML = `
      <div class="si-pip-head">
        <span class="si-pip-title">SENSOR // 2D Z-DEPTH</span>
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
        <span id="si-pip-sector">CAL // 4×3M</span>
      </div>
      <div class="si-pip-meta">
        <span id="si-pip-gps" class="muted">DIST 5.0 m · 0°</span>
      </div>
      <div class="si-pip-bar" aria-hidden="true"></div>`;
    root.appendChild(pip);

    // Floating viewport toggle for Diorama traffic animation & live re-scan
    const animBtn = document.createElement('button');
    animBtn.id = 'si-anim-toggle';
    animBtn.type = 'button';
    animBtn.className = 'si-anim-pill is-hidden';
    animBtn.setAttribute('aria-pressed', 'false');
    animBtn.dataset.tip = 'Pause or resume diorama traffic animation and live re-scan';
    animBtn.innerHTML = `<span class="si-anim-dot" aria-hidden="true"></span><span class="si-anim-label">Pause Anim</span>`;
    root.appendChild(animBtn);

    const pipCanvas = pip.querySelector('#si-depth-canvas');
    const pipCtx = pipCanvas.getContext('2d');
    const pipW = 160;
    const pipH = 120;
    const pipImg = pipCtx.createImageData(pipW, pipH);

    // ── scene ──
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d12);
    scene.fog = new THREE.FogExp2(0x0b0d12, 0.012);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.0;
    const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x20180f, 1.2);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(10, 20, 10);
    scene.add(key);
    const floorGrid = createFloorGrid();
    scene.add(floorGrid);

    const calPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 3),
      new THREE.MeshStandardMaterial({
        color: 0x111a2e,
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
    const calStand = new THREE.Group();
    const standMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
    const legGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.35, 10);
    const footGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.02, 16);
    for (const sx of [-1.55, 1.55]) {
      const leg = new THREE.Mesh(legGeo, standMat);
      leg.position.set(sx, -1.675, 0);
      const foot = new THREE.Mesh(footGeo, standMat);
      foot.position.set(sx, -1.84, 0);
      calStand.add(leg, foot);
    }
    // External CAD dimension bar + pill callout above the board
    const dimPts = [
      new THREE.Vector3(-2, 1.62, 0), new THREE.Vector3(2, 1.62, 0),
      new THREE.Vector3(-2, 1.54, 0), new THREE.Vector3(-2, 1.7, 0),
      new THREE.Vector3(2, 1.54, 0), new THREE.Vector3(2, 1.7, 0),
      new THREE.Vector3(0, 1.62, 0), new THREE.Vector3(0, 1.82, 0),
    ];
    const dimLine = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(dimPts),
      new THREE.LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.78 }),
    );
    const { sprite: calCallout, tex: calloutTex } = makeCalibrationCalloutSprite();
    calCallout.position.set(0, 2.02, 0);
    calStand.add(dimLine, calCallout);
    calPlane.add(calBorder, calStand);
    calPlane.layers.set(LAYER_CAL);
    calPlane.layers.enable(0);
    calPlane.position.set(0, CAL_CENTER_Y, 0);
    scene.add(calPlane);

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
    const scanExcluded = [calBorder, calStand];
    const gtDepthOccluders = [];
    const gtVisuals = [];
    const sectorGroups = new Map();
    const sectorMixers = new Map();
    const glbRotors = [];
    let glbGimbalYaw = null;
    let glbGimbalPitch = null;

    // Drone → gimbal (yaw, pitch) → sensor camera + volumetric frustum cone
    const drone = new THREE.Group();
    const yawNode = new THREE.Object3D();
    const pitchNode = new THREE.Object3D();
    drone.add(yawNode);
    yawNode.add(pitchNode);
    const sensor = new THREE.PerspectiveCamera(SENSOR.FOV, SENSOR.W / SENSOR.H, SENSOR.near, SENSOR.far);
    sensor.position.set(0, 0, -0.059);
    pitchNode.add(sensor);
    const frustum = createSensorFrustum(SENSOR.FOV, SENSOR.W / SENSOR.H);
    frustum.group.scale.setScalar(5.0);
    sensor.add(frustum.group);
    scene.add(drone);

    // Pre-allocated point cloud & depth buffers (resized only when resolution tier changes)
    let sensorW = SENSOR.W;
    let sensorH = SENSOR.H;
    let K = intrinsicsFromFov(SENSOR.FOV, sensorW, sensorH);
    let depthBuf = new Float32Array(sensorW * sensorH);
    let ptBuf = new Float32Array(sensorW * sensorH * 3);
    let colBuf = new Float32Array(sensorW * sensorH * 3);
    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute('position', new THREE.BufferAttribute(ptBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setAttribute('color', new THREE.BufferAttribute(colBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setDrawRange(0, 0);
    const cloudMat = makePointCloudMaterial();
    const cloud = new THREE.Points(cloudGeo, cloudMat);
    cloud.renderOrder = 3;
    cloud.frustumCulled = false;
    scene.add(cloud);

    const hasFloatRT = renderer.capabilities.isWebGL2 || renderer.extensions.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(sensorW, sensorH, {
      type: hasFloatRT ? THREE.FloatType : THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    const dMat = depthMaterial();
    let rgba = new Float32Array(sensorW * sensorH * 4);

    const state = {
      mode: 'cal',
      sector: 'fi',
      tilt: 0,
      alt: 1.5,
      pitch: 0,
      yaw: 0,
      resIndex: 1,
      stride: 1,
      showGroundTruth: true,
      showPip: true,
      animPaused: false,
      calib: {},
      keys: new Set(),
      lastCount: 0,
    };
    let isModeTransitioning = false;
    let lastScanMs = 0;
    let confirmedHighRes = false;

    const syncCloudAppearance = (theme = getTheme()) => {
      const dark = theme === 'dark';
      const glowScan = dark && state.mode === 'scan';
      const nextBlend = glowScan ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (cloudMat.blending !== nextBlend) {
        cloudMat.blending = nextBlend;
        cloudMat.needsUpdate = true;
      }
      const base = state.mode === 'cal' ? 0.055 : glowScan ? 0.145 : 0.14;
      cloudMat.uniforms.uSize.value = Math.max(0.028, base * Math.pow(320 / sensorW, 0.65) * Math.pow(state.stride, 0.75));
      cloudMat.uniforms.uScale.value = renderer.domElement.height * 0.5 || 450;
      cloudMat.uniforms.uGlow.value = glowScan ? 1.0 : 0.0;
      cloudMat.uniforms.uInk.value = !dark && state.mode === 'scan' ? 1.0 : 0.0;
      cloudMat.uniforms.uOpacity.value = glowScan ? 0.48 : 0.96;
      cloudMat.uniforms.uTint.value.setHex(0xffffff);
    };

    const setSensorResolution = (resIdx) => {
      const preset = RES_PRESETS[resIdx] || RES_PRESETS[1];
      state.resIndex = resIdx;
      state.stride = preset.stride;
      const targetW = Math.max(320, preset.w);
      const targetH = Math.max(240, preset.h);
      if (targetW !== sensorW || targetH !== sensorH) {
        sensorW = targetW;
        sensorH = targetH;
        const maxPts = sensorW * sensorH;
        K = intrinsicsFromFov(SENSOR.FOV, sensorW, sensorH);
        depthBuf = new Float32Array(maxPts);
        ptBuf = new Float32Array(maxPts * 3);
        colBuf = new Float32Array(maxPts * 3);
        rgba = new Float32Array(maxPts * 4);
        cloudGeo.setAttribute('position', new THREE.BufferAttribute(ptBuf, 3).setUsage(THREE.DynamicDrawUsage));
        cloudGeo.setAttribute('color', new THREE.BufferAttribute(colBuf, 3).setUsage(THREE.DynamicDrawUsage));
        cloudGeo.setDrawRange(0, 0);
        rt.setSize(sensorW, sensorH);
      }
      syncCloudAppearance();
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
      strideSlider.value = state.resIndex;
      strideOut.textContent = (RES_PRESETS[state.resIndex] || RES_PRESETS[1]).label;
      applyGimbal();
    };

    const syncGimbalNodes = () => {
      if (glbGimbalYaw) yawNode.position.copy(glbGimbalYaw.position);
      if (glbGimbalPitch) pitchNode.position.copy(glbGimbalPitch.position);
    };

    const setCalibrationPose = () => {
      syncGimbalNodes();
      const gy = yawNode.position.y + pitchNode.position.y;
      const gz = yawNode.position.z + pitchNode.position.z + sensor.position.z;
      drone.position.set(0, CAL_CENTER_Y - gy, CAL_DIST - gz);
      drone.rotation.set(0, 0, 0);
      state.alt = CAL_CENTER_Y - gy;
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
        const sy = Math.floor((py * sensorH) / pipH);
        for (let px = 0; px < pipW; px++) {
          const sx = Math.floor((px * sensorW) / pipW);
          const d = depthBuf[sy * sensorW + sx];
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
      pip.querySelector('#si-pip-sector').textContent = state.mode === 'cal' ? 'CAL // 4×3M' : meta.code;
      pip.querySelector('#si-pip-gps').textContent = state.mode === 'cal' ? `DIST ${CAL_DIST.toFixed(1)} m · ${state.tilt}°` : meta.gps;
      pip.querySelector('#si-pip-range').textContent = `D: ${stats.minDepth.toFixed(1)}–${stats.maxDepth.toFixed(1)} m`;
      const resLabel = (RES_PRESETS[state.resIndex] || RES_PRESETS[1]).label;
      pip.querySelector('#si-pip-res').textContent = `${resLabel} @ ${state.stride}x`;
      pip.querySelector('#si-pip-rays').textContent = `${stats.validCount.toLocaleString()} rays`;
    };

    /** Depth pass → readback → back-projection. Zero per-frame allocations. */
    const scan = () => {
      const t0 = performance.now();
      drone.updateMatrixWorld(true);
      sensor.layers.set(state.mode === 'cal' ? LAYER_CAL : 0);
      frustum.group.scale.setScalar(state.mode === 'cal' ? 5.0 : 18.0);
      syncCloudAppearance();

      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      const prevFog = scene.fog;
      const hidden = [cloud, frustum.group, drone, floorGrid, ...scanExcluded];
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
      renderer.readRenderTargetPixels(rt, 0, 0, sensorW, sensorH, rgba);
      renderer.setRenderTarget(null);
      renderer.setClearColor(prevClear, prevAlpha);
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      scene.fog = prevFog;
      hidden.forEach((o, i) => (o.visible = prevVis[i]));
      gtDepthOccluders.forEach((o, i) => (o.visible = prevGt[i]));

      rgbaReadbackToDepth(rgba, sensorW, sensorH, 0, depthBuf);
      const { count } = backProjectDepthBuffer(depthBuf, K, sensor.matrixWorld.elements, {
        stride: state.stride,
        maxDepth: SENSOR.far * 0.99,
        out: ptBuf,
      });
      const maxH = state.mode === 'cal' ? 3.8 : 16.5;
      for (let i = 0; i < count; i++) {
        sampleSpectralColormap(ptBuf[i * 3 + 1] / maxH, colBuf, i * 3);
      }
      cloudGeo.setDrawRange(0, count);
      cloudGeo.attributes.position.needsUpdate = true;
      cloudGeo.attributes.color.needsUpdate = true;
      state.lastCount = count;

      const stats = computeDepthStats(depthBuf, SENSOR.far * 0.99);
      drawPipMonitor(stats);
      lastScanMs = performance.now() - t0;
      return { count };
    };

    const calibrate = (tiltDeg) => {
      state.tilt = tiltDeg;
      calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
      calPlane.position.set(0, CAL_CENTER_Y, 0);
      calPlane.updateMatrixWorld(true);
      setCalibrationPose();
      const { count } = scan();
      const plane = makeCalibrationPlane({ width: 4, height: 3, center: [0, CAL_CENTER_Y, 0], tiltDeg });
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
    camera.position.set(-6.9, 4.2, 7.65);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-0.3, CAL_CENTER_Y, 1.95);
    controls.enableDamping = true;
    controls.minDistance = 2.2;
    controls.maxDistance = 9.0;
    controls.maxPolarAngle = Math.PI * 0.55;

    const composerRT = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
      type: hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0,
    });
    const composer = new EffectComposer(renderer, composerRT);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.34, 0.45, 0.88);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const killTransitionTweens = () => {
      gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
    };

    const syncGroundTruthVisibility = () => {
      for (const o of gtVisuals) o.visible = state.showGroundTruth;
    };

    const syncOrbitLimits = () => {
      if (isModeTransitioning) {
        controls.minDistance = 2.2;
        controls.maxDistance = 68;
        controls.maxPolarAngle = Math.PI * 0.55;
        return;
      }
      const inScan = state.mode === 'scan';
      controls.minDistance = inScan ? 8 : 2.2;
      controls.maxDistance = inScan ? 68 : 9.0;
      controls.maxPolarAngle = inScan ? Math.PI * 0.495 : Math.PI * 0.55;
    };

    const syncSectorVisibility = () => {
      const inScan = state.mode === 'scan';
      calPlane.visible = !inScan;
      floorGrid.position.y = inScan ? -2.02 : 0;
      dioramaRoot.visible = inScan && sectorGroups.has(state.sector);
      for (const [id, grp] of sectorGroups) grp.visible = id === state.sector;
      syncOrbitLimits();
      syncGroundTruthVisibility();
      animBtn.classList.toggle('is-hidden', !inScan);
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === state.mode));
      root.querySelectorAll('#si-tilt button').forEach((x) => x.classList.toggle('on', !inScan && +x.dataset.t === state.tilt));
      root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', inScan && x.dataset.s === state.sector));
      const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fi;
      root.querySelector('#si-sector-title').textContent = inScan ? `${meta.code} · ${meta.gps}` : 'CAL // 4.0×3.0 m target at 5.0 m';
      root.querySelector('#si-sector-sub').textContent = inScan ? meta.regime : 'Select a sector to scan';
    };

    const transitionToCal = (tiltDeg) => {
      state.tilt = tiltDeg;
      state.mode = 'cal';
      isModeTransitioning = true;
      cloudGeo.setDrawRange(0, 0);
      state.lastCount = 0;
      frustum.group.visible = false;
      syncSectorVisibility();
      killTransitionTweens();
      calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
      const gy = yawNode.position.y + pitchNode.position.y;
      const gz = yawNode.position.z + pitchNode.position.z + sensor.position.z;
      gsap.to(drone.position, { x: 0, y: CAL_CENTER_Y - gy, z: CAL_DIST - gz, duration: 0.75, ease: 'power2.inOut' });
      gsap.to(camera.position, { x: -6.9, y: 4.2, z: 7.65, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(controls.target, { x: -0.3, y: CAL_CENTER_Y, z: 1.95, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(state, {
        pitch: 0,
        yaw: 0,
        duration: 0.75,
        ease: 'power2.inOut',
        onUpdate: syncControlsUI,
        onComplete: () => {
          isModeTransitioning = false;
          syncOrbitLimits();
          frustum.group.visible = true;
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
    const gltfLoader = new GLTFLoader(loadingManager);
    gltfLoader.setDRACOLoader(draco);

    const rotorBlurTex = makeRotorBlurTexture();
    const rotorBlurMat = new THREE.MeshBasicMaterial({
      map: rotorBlurTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rotorBlurGeo = new THREE.CircleGeometry(0.165, 28);
    rotorBlurGeo.rotateX(-Math.PI / 2);

    // Procedural organic bead-blast + micro-scratch surface maps for high-tech drone PBR materials
    const droneSurfaceMaps = (() => {
      const size = 256;
      const height = new Float32Array(size * size);
      let seed = 0x51e11a;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const addTileableNoise = (gridSize, amp) => {
        const g = new Float32Array(gridSize * gridSize);
        for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
        for (let y = 0; y < size; y++) {
          const gy = (y / size) * gridSize;
          const y0 = Math.floor(gy) % gridSize;
          const y1 = (y0 + 1) % gridSize;
          const fy = gy - Math.floor(gy);
          const sy = fy * fy * (3 - 2 * fy);
          for (let x = 0; x < size; x++) {
            const gx = (x / size) * gridSize;
            const x0 = Math.floor(gx) % gridSize;
            const x1 = (x0 + 1) % gridSize;
            const fx = gx - Math.floor(gx);
            const sx = fx * fx * (3 - 2 * fx);
            const v0 = g[y0 * gridSize + x0] * (1 - sx) + g[y0 * gridSize + x1] * sx;
            const v1 = g[y1 * gridSize + x0] * (1 - sx) + g[y1 * gridSize + x1] * sx;
            height[y * size + x] += (v0 * (1 - sy) + v1 * sy) * amp;
          }
        }
      };
      addTileableNoise(24, 0.24);
      addTileableNoise(56, 0.18);
      for (let i = 0; i < height.length; i++) height[i] += (rand() - 0.5) * 0.16;
      for (let s = 0; s < 180; s++) {
        const x = rand() * size;
        const y = rand() * size;
        const ang = rand() * Math.PI * 2;
        const len = 8 + rand() * 24;
        const depth = (rand() > 0.5 ? 1 : -1) * (0.04 + rand() * 0.08);
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        for (let t = 0; t < len; t++) {
          const px = ((Math.round(x + dx * t) % size) + size) % size;
          const py = ((Math.round(y + dy * t) % size) + size) % size;
          height[py * size + px] += depth * Math.sin((t / len) * Math.PI);
        }
      }
      const roughData = new Uint8Array(size * size * 4);
      const normData = new Uint8Array(size * size * 4);
      for (let i = 0; i < height.length; i++) {
        const rv = Math.max(196, Math.min(248, Math.round(224 + height[i] * 34)));
        const o = i * 4;
        roughData[o] = rv;
        roughData[o + 1] = rv;
        roughData[o + 2] = rv;
        roughData[o + 3] = 255;
      }
      const strength = 0.55;
      for (let y = 0; y < size; y++) {
        const ym = (y - 1 + size) % size;
        const yp = (y + 1) % size;
        for (let x = 0; x < size; x++) {
          const xm = (x - 1 + size) % size;
          const xp = (x + 1) % size;
          const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
          const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
          const len = Math.hypot(-dx, -dy, 1);
          const o = (y * size + x) * 4;
          normData[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
          normData[o + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
          normData[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
          normData[o + 3] = 255;
        }
      }
      const makeTex = (data) => {
        const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.repeat.set(4, 4);
        tex.needsUpdate = true;
        return tex;
      };
      return { normalMap: makeTex(normData), roughnessMap: makeTex(roughData) };
    })();

    const droneMats = {
      body: new THREE.MeshPhysicalMaterial({
        color: 0x4b5668,
        roughness: 0.38,
        metalness: 0.58,
        roughnessMap: droneSurfaceMaps.roughnessMap,
        normalMap: droneSurfaceMaps.normalMap,
        normalScale: new THREE.Vector2(0.055, 0.055),
        clearcoat: 0.24,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.15,
      }),
      frame: new THREE.MeshPhysicalMaterial({
        color: 0x181d26,
        roughness: 0.52,
        metalness: 0.36,
        roughnessMap: droneSurfaceMaps.roughnessMap,
        normalMap: droneSurfaceMaps.normalMap,
        normalScale: new THREE.Vector2(0.075, 0.075),
        clearcoat: 0.08,
        clearcoatRoughness: 0.35,
        envMapIntensity: 1.1,
      }),
      metal: new THREE.MeshPhysicalMaterial({
        color: 0x8e9bb0,
        roughness: 0.26,
        metalness: 0.88,
        roughnessMap: droneSurfaceMaps.roughnessMap,
        normalMap: droneSurfaceMaps.normalMap,
        normalScale: new THREE.Vector2(0.045, 0.045),
        clearcoat: 0.14,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.35,
      }),
      copper: new THREE.MeshStandardMaterial({
        color: 0xd97d45,
        roughness: 0.24,
        metalness: 0.88,
        normalMap: droneSurfaceMaps.normalMap,
        normalScale: new THREE.Vector2(0.04, 0.04),
        envMapIntensity: 1.35,
      }),
      rotor: new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.34, metalness: 0.30, transparent: true, opacity: 0.72 }),
      gimbal: new THREE.MeshPhysicalMaterial({
        color: 0x2c3340,
        roughness: 0.28,
        metalness: 0.72,
        roughnessMap: droneSurfaceMaps.roughnessMap,
        normalMap: droneSurfaceMaps.normalMap,
        normalScale: new THREE.Vector2(0.04, 0.04),
        clearcoat: 0.22,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.25,
      }),
      led: new THREE.MeshStandardMaterial({ color: 0x9cf4ff, emissive: 0x38d6ff, emissiveIntensity: 2.3, roughness: 0.15 }),
    };

    const loadDrone = () =>
      loadGlbWithRetry(gltfLoader, '/models/spatial/drone.glb', { isAlive: () => alive })
        .then((gltf) => {
          if (!alive) { disposeObject(gltf.scene); return; }
          const rotorNodes = [];
          gltf.scene.traverse((c) => {
            if (!c.isMesh) return;
            if (c.name.startsWith('Rotor_')) {
              c.material = droneMats.rotor;
              rotorNodes.push(c);
            } else if (c.name.startsWith('LED_')) {
              c.material = droneMats.led;
            } else if (c.name.startsWith('Frame_')) {
              c.material = droneMats.frame;
            } else if (c.name.startsWith('Metal_')) {
              c.material = droneMats.metal;
            } else if (c.name.startsWith('Copper_')) {
              c.material = droneMats.copper;
            } else if (c.name.startsWith('Gimbal_')) {
              c.material = c.name === 'Gimbal_Yaw' ? droneMats.frame : droneMats.gimbal;
            } else {
              c.material = droneMats.body;
            }
          });
          // Attach blur discs after traverse so traverse never overwrites rotorBlurMat
          for (const c of rotorNodes) {
            const disc = new THREE.Mesh(rotorBlurGeo, rotorBlurMat);
            disc.position.y = 0.002;
            disc.renderOrder = 4;
            c.add(disc);
            const dir = /FL|RR/.test(c.name) ? 1 : -1;
            const idx = glbRotors.length;
            c.rotation.y = idx * 0.78;
            glbRotors.push({ mesh: c, speed: dir * (54 + idx * 4.5) });
          }
          glbGimbalYaw = gltf.scene.getObjectByName('Gimbal_Yaw') || null;
          glbGimbalPitch = gltf.scene.getObjectByName('Gimbal_Pitch') || null;
          syncGimbalNodes();
          if (state.mode === 'cal') setCalibrationPose();
          applyGimbal();
          drone.add(gltf.scene);
        })
        .catch(() => {
          if (alive) showAssetRetryBanner(root, 'drone.glb', loadDrone);
        });

    const loadSector = (meta) =>
      loadGlbWithRetry(gltfLoader, meta.url, { isAlive: () => alive })
        .then((gltf) => {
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
          if (!isModeTransitioning && state.mode === 'scan' && state.sector === meta.id) scan();
        })
        .catch(() => {
          if (alive) showAssetRetryBanner(root, `${meta.shortLabel} model`, () => loadSector(meta));
        });

    const droneReady = loadDrone();
    for (const meta of SECTOR_LIST) loadSector(meta);

    const activateScanSector = (sectorId, animateCam = true, runScan = true) => {
      const meta = SCAN_SECTORS[sectorId] || SCAN_SECTORS.fr;
      const wasCal = state.mode === 'cal';
      state.sector = meta.id;
      state.mode = 'scan';
      cloudGeo.setDrawRange(0, 0);
      state.lastCount = 0;
      if (glbGimbalYaw) yawNode.position.copy(glbGimbalYaw.position);
      if (glbGimbalPitch) pitchNode.position.copy(glbGimbalPitch.position);
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === 'scan'));
      root.querySelectorAll('#si-sector button').forEach((x) => x.classList.toggle('on', x.dataset.s === meta.id));
      syncSectorVisibility();
      if (animateCam) {
        const dp = meta.defaultDronePose;
        killTransitionTweens();
        isModeTransitioning = wasCal;
        frustum.group.visible = !wasCal;
        // Climb clear of diorama rooftops before horizontal flight when entering from calibration
        gsap.to(drone.position, { y: dp.y, duration: wasCal ? 0.65 : 1.0, ease: 'power2.out' });
        gsap.to(drone.position, {
          x: dp.x, z: dp.z, duration: 1.15, ease: 'power2.inOut',
          onUpdate: () => {
            syncControlsUI();
            if (!wasCal && runScan) scan();
          },
          onComplete: () => {
            isModeTransitioning = false;
            syncOrbitLimits();
            frustum.group.visible = true;
            if (alive && runScan) scan();
          },
        });
        gsap.to(state, { pitch: dp.pitch, yaw: dp.yaw, duration: 1.0, ease: 'power2.inOut', onUpdate: syncControlsUI });
        gsap.to(camera.position, { x: meta.camPose.pos[0], y: meta.camPose.pos[1], z: meta.camPose.pos[2], duration: 1.15, ease: 'power2.inOut' });
        gsap.to(controls.target, { x: meta.camPose.target[0], y: meta.camPose.target[1], z: meta.camPose.target[2], duration: 1.15, ease: 'power2.inOut' });
      } else {
        isModeTransitioning = false;
        syncOrbitLimits();
        frustum.group.visible = true;
        if (runScan) scan();
      }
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

    animBtn.addEventListener('click', () => {
      state.animPaused = !state.animPaused;
      animBtn.classList.toggle('is-paused', state.animPaused);
      animBtn.setAttribute('aria-pressed', String(state.animPaused));
      animBtn.querySelector('.si-anim-label').textContent = state.animPaused ? 'Resume Anim' : 'Pause Anim';
      if (!state.animPaused && state.mode === 'scan') scan();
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

    const applyResolution = (resIdx) => {
      setSensorResolution(resIdx);
      syncControlsUI();
      if (state.mode === 'cal') {
        calibrate(state.tilt);
        renderMetrics();
      } else {
        scan();
      }
    };

    const showResolutionWarning = (nextIdx, message) => {
      root.querySelector('.si-res-modal')?.remove();
      const prevIdx = state.resIndex;
      const nextPreset = RES_PRESETS[nextIdx] || RES_PRESETS[1];
      const prevPreset = RES_PRESETS[prevIdx] || RES_PRESETS[1];
      const modal = document.createElement('div');
      modal.className = 'si-res-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      const ptsK = Math.round((nextPreset.w * nextPreset.h) / 1000);
      modal.innerHTML = `
        <div class="si-res-card">
          <div class="si-res-head">
            <span class="si-res-kicker"><i aria-hidden="true"></i>PERFORMANCE // HIGH-RES SCAN</span>
            <span class="si-res-badge">${nextPreset.label} · ~${ptsK.toLocaleString()}k pts</span>
          </div>
          <p class="si-res-msg">${message}</p>
          <div class="si-res-actions">
            <button type="button" data-act="keep">Keep ${prevPreset.label}</button>
            <button type="button" data-act="go" class="on">Continue</button>
          </div>
        </div>`;
      modal.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button');
        if (!btn && ev.target !== modal) return;
        const act = btn?.dataset.act || 'keep';
        modal.remove();
        if (act === 'go') {
          confirmedHighRes = true;
          applyResolution(nextIdx);
        } else {
          strideSlider.value = prevIdx;
          strideOut.textContent = prevPreset.label;
        }
      });
      root.appendChild(modal);
    };

    strideSlider.addEventListener('input', (e) => {
      const nextIdx = +e.target.value;
      const preset = RES_PRESETS[nextIdx] || RES_PRESETS[1];
      const risk = !confirmedHighRes ? assessResolutionRisk(preset, { lastScanMs, hasFloatRT, renderer }) : null;
      if (risk) {
        strideOut.textContent = preset.label;
        showResolutionWarning(nextIdx, risk);
        return;
      }
      applyResolution(nextIdx);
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
      floorGrid.material.uniforms.uColorMinor.value.setHex(dark ? 0x263147 : 0xcbd2de);
      floorGrid.material.uniforms.uColorMajor.value.setHex(dark ? 0x41537a : 0x9aa5b8);
      floorGrid.material.uniforms.uOpacity.value = dark ? 0.65 : 0.6;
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
      syncCloudAppearance(theme);
      droneMats.body.color.setHex(dark ? 0x7b8aa1 : 0x323b4a);
      droneMats.frame.color.setHex(dark ? 0x1a1f28 : 0x1e2430);
      droneMats.rotor.color.setHex(dark ? 0x262e3d : 0x1e293b);
      droneMats.gimbal.color.setHex(dark ? 0x2c3340 : 0x363f4f);
      droneMats.led.emissiveIntensity = dark ? 2.0 : 1.5;
      scene.environmentIntensity = dark ? 0.85 : 1.15;
      frustum.lineMat.color.setHex(dark ? 0x38d6ff : 0x6346e8);
      frustum.pyrMat.uniforms.uColor.value.setHex(dark ? 0x38d6ff : 0x6346e8);
      frustum.pyrMat.uniforms.uOpacity.value = dark ? 0.26 : 0.22;
      frustum.pyrMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      calPlane.material.color.setHex(dark ? 0x111a2e : 0xe8ecf4);
      calBorder.material.color.setHex(dark ? 0x826df6 : 0x6346e8);
      hemi.color.setHex(dark ? 0xbfd6ff : 0xffffff);
      hemi.groundColor.setHex(dark ? 0x20180f : 0xcbd0db);
      hemi.intensity = dark ? 1.2 : 1.5;
    };
    syncSceneTheme(getTheme());
    const offTheme = onThemeChange(syncSceneTheme);

    ctx = {
      scene, envRT, composer, composerRT, controls, rt, dMat, rotorBlurTex, calloutTex, droneSurfaceMaps, onKey, offTheme, drone, camera, calPlane, state,
      draco, sectorMixers, disposeAlive: () => { alive = false; },
    };

    await droneReady;
    if (!alive) return;

    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    let animScanTimer = 0;
    sm.setView({
      scene,
      camera,
      resize: (w, h) => {
        applyHudViewOffset(camera, root, w, h);
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
        syncCloudAppearance();
      },
      render: () => {
        if (getTheme() === 'dark' && state.mode === 'scan') {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      },
      update(dt) {
        controls.update();
        for (const r of glbRotors) r.mesh.rotation.y += dt * r.speed;
        if (state.mode !== 'scan') return;
        const activeMixer = sectorMixers.get(state.sector);
        if (activeMixer && !state.animPaused) {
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
        } else if (!isModeTransitioning && activeMixer && !state.animPaused && animScanTimer >= 0.08) {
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
    ctx.composer?.dispose();
    ctx.composerRT?.dispose();
    ctx.rt.dispose();
    ctx.dMat.dispose();
    ctx.rotorBlurTex?.dispose();
    ctx.calloutTex?.dispose();
    ctx.droneSurfaceMaps?.normalMap?.dispose();
    ctx.droneSurfaceMaps?.roughnessMap?.dispose();
    ctx.scene.environment = null;
    ctx.envRT?.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
