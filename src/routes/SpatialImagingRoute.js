import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { caseStudy, fmt } from '../core/ui.js';
import {
  DEG2RAD, intrinsicsFromFov, rgbaReadbackToDepth, backProjectDepthBuffer, makeCalibrationPlane, evaluateCalibration,
} from '../math/spatialImagingMath.js';

/**
 * Project 02 — Drone-based Spatial Scanning & 3D Reconstruction (scaffold: Phases 1–3, Phase 4 basic flight).
 * Depth pass writes linear optical-axis depth D = −z_view into a FloatType colour target
 * (WebGL cannot read DEPTH_ATTACHMENT). CPU back-projection in OpenGL camera space (−Z fwd, +Y up),
 * then P_world = camera.matrixWorld · P_cam.
 */
const SENSOR = { W: 320, H: 240, FOV: 60, near: 0.1, far: 120 };
const CAL_DIST = 5.0;
const LAYER_CAL = 1;

let ctx = null;

const depthMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;               // linear optical-axis depth (positive)
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vDepth;
      void main() { gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0); }`,
    side: THREE.DoubleSide,
  });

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
        <div class="row" id="si-mode"><button data-m="cal" class="on">Calibration plane</button><button data-m="scan">Urban scan</button></div>
        <div class="row" id="si-tilt"><button data-t="0" class="on">0° plane</button><button data-t="30">30° tilt</button></div>
        <label>Gimbal pitch <input id="si-pitch" type="range" min="-90" max="30" step="1" value="0" /><output id="si-pitch-o">0°</output></label>
        <label>Gimbal yaw <input id="si-yaw" type="range" min="-180" max="180" step="1" value="0" /><output id="si-yaw-o">0°</output></label>
        <p class="muted mono" style="margin:0">Urban scan: <span class="hint-fine">WASD fly · Q/E altitude</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom</span></p>
        <div class="hud-section-divider">// GEOMETRIC &amp; CALIBRATION VALIDATION</div>
        <table class="metrics" id="si-metrics"></table>`,
      stages: {
        Problem: '<p>How does a camera sensor turn pixels into metric 3D geometry across diverse topologies (courtyards, rolling terrain, viaducts, oblique roofs), and how can we prove the reconstruction and occlusion shadows are geometrically accurate?</p>',
        Objective: '<p>Simulate a real-time drone-mounted depth sensor, stream a live 2D Z-depth feed alongside X-ray holographic ground truth, and quantify stride-aware calibration accuracy.</p>',
        'Technical Approach': `<ul>
          <li>Depth pass: <code>D(u,v) = &minus;z_view</code> into a <code>FloatType</code> target (no DEPTH_ATTACHMENT readback).</li>
          <li><code>x = (u&minus;cx)/fx&middot;D</code>, <code>y = &minus;(v&minus;cy)/fy&middot;D</code>, <code>z = &minus;D</code> (OpenGL &minus;Z forward, +Y up), <code>fx = fy = (H/2)/tan(FOV/2)</code>.</li>
          <li><code>P_world = camera.matrixWorld &middot; P_cam</code> with zero-allocation buffer reuse &amp; stride-aware ray sampling (1&times;&ndash;4&times;).</li>
          <li>Dual-pass ground truth: solid depth occluders for ray blocking + X-ray <code>EdgesGeometry</code> wireframe &amp; volumetric frustum cone.</li></ul>`,
        Implementation: '<p class="muted">Scaffold: CPU readback reconstruction, 4.0 &times; 3.0 m calibration plane, gimbal + frustum, and WASD/QE flight; upgrading to 4-sector holographic test dioramas, real-time stride-aware scan loop, 2D Z-Depth monitor, and zero-texture <code>.glb</code> asset hooks.</p>',
        Evaluation: '<p>4.0 &times; 3.0 m target at 5.0 m (0&deg; and 30&deg;): point-to-plane RMSE (&le; 1e-4 m) and reconstructed &Delta;X/&Delta;Y vs. ground truth, bounded by stride-aware pixel footprint.</p>',
        Limitations: '<ul><li>Single-frame real-time frustum reconstruction (no multi-frame SLAM / ICP accumulation) so occlusion voids stay directly interpretable.</li><li>Synthetic depth from a virtual camera &mdash; no physical LiDAR, drone hardware, or photogrammetric <code>.las</code>/<code>.ply</code> export.</li></ul>',
      },
    });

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
      new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.9, side: THREE.DoubleSide }),
    );
    calPlane.layers.set(LAYER_CAL);
    calPlane.layers.enable(0);
    calPlane.position.set(0, 1.5 + 0.01, 0);
    scene.add(calPlane);

    const city = new THREE.Group();
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x6c7685, roughness: 0.8 });
    const rng = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    for (let gx = -4; gx <= 4; gx++) for (let gz = -5; gz <= -1; gz++) {
      if (rng() < 0.25) continue;
      const h = 3 + rng() * 14;
      const b = new THREE.Mesh(new THREE.BoxGeometry(4 + rng() * 2, h, 4 + rng() * 2), cityMat);
      b.position.set(gx * 9, h / 2, gz * 9 - 6);
      city.add(b);
    }
    scene.add(city);

    // Drone → gimbal (yaw, pitch) → sensor camera
    const drone = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), new THREE.MeshStandardMaterial({ color: 0x222831, metalness: 0.3 }));
    drone.add(body);
    for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 20), new THREE.MeshStandardMaterial({ color: 0xffb347 }));
      r.position.set(x, 0.07, z);
      drone.add(r);
    }
    const yawNode = new THREE.Object3D();
    const pitchNode = new THREE.Object3D();
    drone.add(yawNode);
    yawNode.add(pitchNode);
    const sensor = new THREE.PerspectiveCamera(SENSOR.FOV, SENSOR.W / SENSOR.H, SENSOR.near, SENSOR.far);
    pitchNode.add(sensor);
    scene.add(drone);
    const frustum = new THREE.CameraHelper(sensor);
    scene.add(frustum);

    // Point cloud buffer (reused — no per-scan allocation)
    const K = intrinsicsFromFov(SENSOR.FOV, SENSOR.W, SENSOR.H);
    const maxPts = SENSOR.W * SENSOR.H;
    const ptBuf = new Float32Array(maxPts * 3);
    const colBuf = new Float32Array(maxPts * 3);
    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute('position', new THREE.BufferAttribute(ptBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setAttribute('color', new THREE.BufferAttribute(colBuf, 3).setUsage(THREE.DynamicDrawUsage));
    cloudGeo.setDrawRange(0, 0);
    const cloud = new THREE.Points(cloudGeo, new THREE.PointsMaterial({ size: 0.05, vertexColors: true, sizeAttenuation: true }));
    cloud.frustumCulled = false;
    scene.add(cloud);

    const rt = new THREE.WebGLRenderTarget(SENSOR.W, SENSOR.H, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true });
    const dMat = depthMaterial();
    const rgba = new Float32Array(SENSOR.W * SENSOR.H * 4);

    const state = { mode: 'cal', tilt: 0, pitch: 0, yaw: 0, calib: {}, keys: new Set(), scanTimer: 0 };

    const setCalibrationPose = () => {
      drone.position.set(0, 1.5, CAL_DIST);
      drone.rotation.set(0, 0, 0);
      yawNode.rotation.set(0, 0, 0);
      pitchNode.rotation.set(0, 0, 0);
    };
    const applyGimbal = () => {
      yawNode.rotation.y = state.yaw * DEG2RAD;
      pitchNode.rotation.x = state.pitch * DEG2RAD;
    };

    /** Depth pass → readback → back-projection. Returns { count } and fills the reused buffers. */
    const scan = () => {
      drone.updateMatrixWorld(true);
      sensor.layers.set(state.mode === 'cal' ? LAYER_CAL : 0);
      const prevOverride = scene.overrideMaterial, prevBg = scene.background, prevFog = scene.fog;
      const hidden = [cloud, frustum, drone, grid];
      hidden.forEach((o) => (o.visible = false));
      scene.overrideMaterial = dMat;
      scene.background = null;
      scene.fog = null;
      const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0); // D = 0 → invalid sample
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, sensor);
      renderer.readRenderTargetPixels(rt, 0, 0, SENSOR.W, SENSOR.H, rgba);
      renderer.setRenderTarget(null);
      renderer.setClearColor(prevClear, prevAlpha);
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      scene.fog = prevFog;
      hidden.forEach((o) => (o.visible = true));

      const depth = rgbaReadbackToDepth(rgba, SENSOR.W, SENSOR.H);
      const { count } = backProjectDepthBuffer(depth, K, sensor.matrixWorld.elements, { out: ptBuf, maxDepth: SENSOR.far * 0.99 });
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        c.setHSL(0.6 - Math.min(Math.max(ptBuf[i * 3 + 1] / 18, 0), 1) * 0.6, 0.9, 0.55);
        colBuf.set([c.r, c.g, c.b], i * 3);
      }
      cloudGeo.setDrawRange(0, count);
      cloudGeo.attributes.position.needsUpdate = true;
      cloudGeo.attributes.color.needsUpdate = true;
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
      const ev = evaluateCalibration(ptBuf, count, plane, K, CAL_DIST);
      state.calib[tiltDeg] = ev;
      return ev;
    };

    const render = () => {
      const row = (t) => {
        const e = state.calib[t];
        if (!e) return '';
        const tol = 2 * e.footprint;
        const cls = (v, th) => (v <= th ? 'pass' : 'fail');
        return `<tr><td colspan="2" class="muted">${t}° plane · ${e.count} pts · footprint ${fmt(e.footprint, 4)} m</td></tr>
          <tr><td>point-to-plane RMSE</td><td class="${cls(e.rmse, 1e-3)}">${fmt(e.rmse)} m</td></tr>
          <tr><td>ΔX (truth 4.0 m)</td><td class="${cls(e.errX, tol)}">${fmt(e.dX)} m</td></tr>
          <tr><td>ΔY (truth 3.0 m)</td><td class="${cls(e.errY, tol)}">${fmt(e.dY)} m</td></tr>`;
      };
      document.getElementById('si-metrics').innerHTML = row(0) + row(30);
      setRouteMetrics('spatial-imaging', {
        intrinsics: K, convention: 'OpenGL -Z forward, +Y up',
        calibration: state.calib[0], calibrationTilt30: state.calib[30], mode: state.mode,
      });
    };

    // Phase 2 validation on mount (0° and 30°), then leave the selected tilt visible
    calibrate(30);
    calibrate(0);
    render();

    // ── interaction ──
    const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);
    camera.position.set(-9, 6, 11);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, 2);
    controls.enableDamping = true;

    const pitchSlider = root.querySelector('#si-pitch');
    const yawSlider = root.querySelector('#si-yaw');
    const pitchOut = root.querySelector('#si-pitch-o');
    const yawOut = root.querySelector('#si-yaw-o');
    const syncGimbalUI = () => {
      pitchSlider.value = Math.round(state.pitch);
      yawSlider.value = Math.round(state.yaw);
      pitchOut.textContent = `${Math.round(state.pitch)}°`;
      yawOut.textContent = `${Math.round(state.yaw)}°`;
      applyGimbal();
    };

    const killTransitionTweens = () => {
      gsap.killTweensOf([drone.position, camera.position, controls.target, state]);
    };

    const transitionToCal = (tiltDeg) => {
      state.tilt = tiltDeg;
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
        onUpdate: syncGimbalUI,
        onComplete: () => {
          calibrate(tiltDeg);
          render();
        },
      });
    };

    root.querySelector('#si-tilt').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const tiltDeg = +b.dataset.t;
      const wasScan = state.mode === 'scan';
      root.querySelectorAll('#si-tilt button').forEach((x) => x.classList.toggle('on', x === b));
      state.mode = 'cal';
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === 'cal'));
      if (wasScan) {
        transitionToCal(tiltDeg);
      } else {
        calibrate(tiltDeg);
        render();
      }
    });
    root.querySelector('#si-mode').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x === b));
      state.mode = b.dataset.m;
      if (state.mode === 'cal') {
        transitionToCal(state.tilt);
        return;
      }
      killTransitionTweens();
      gsap.to(drone.position, { x: 0, y: 14, z: 10, duration: 1.4, ease: 'power2.inOut' });
      gsap.to(state, { pitch: -35, yaw: 0, duration: 1.2, ease: 'power2.inOut', onUpdate: syncGimbalUI });
      gsap.to(camera.position, { x: -22, y: 26, z: 30, duration: 1.4, ease: 'power2.inOut' });
      gsap.to(controls.target, { x: 0, y: 4, z: -12, duration: 1.4, ease: 'power2.inOut' });
    });
    for (const id of ['pitch', 'yaw']) {
      root.querySelector(`#si-${id}`).addEventListener('input', (e) => {
        gsap.killTweensOf(state);
        state[id] = +e.target.value;
        root.querySelector(`#si-${id}-o`).textContent = `${state[id]}°`;
        if (state.mode === 'cal') { state.mode = 'scan'; root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x.dataset.m === 'scan')); }
        applyGimbal();
      });
    }
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      e.type === 'keydown' ? state.keys.add(e.code) : state.keys.delete(e.code);
    };
    addEventListener('keydown', onKey);
    addEventListener('keyup', onKey);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      const bg = dark ? 0x0b0d12 : 0xf2f3f6;
      scene.background.setHex(bg);
      scene.fog.color.setHex(bg);
      gridDark.visible = dark;
      gridLight.visible = !dark;
      cityMat.color.setHex(dark ? 0x6c7685 : 0xc6ccd6);
      calPlane.material.color.setHex(dark ? 0xf2f2f2 : 0xdde2eb);
      hemi.color.setHex(dark ? 0xbfd6ff : 0xffffff);
      hemi.groundColor.setHex(dark ? 0x20180f : 0xcbd0db);
      hemi.intensity = dark ? 1.2 : 1.5;
    };
    syncSceneTheme(getTheme());
    const offTheme = onThemeChange(syncSceneTheme);

    ctx = { scene, controls, rt, dMat, onKey, offTheme, drone, camera, calPlane, state };
    sm.setView({
      scene,
      camera,
      update(dt) {
        controls.update();
        if (state.mode !== 'scan') return;
        const v = 8 * dt;
        const k = state.keys;
        const fwd = new THREE.Vector3(-Math.sin(state.yaw * DEG2RAD), 0, -Math.cos(state.yaw * DEG2RAD));
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        if (k.has('KeyW')) drone.position.addScaledVector(fwd, v);
        if (k.has('KeyS')) drone.position.addScaledVector(fwd, -v);
        if (k.has('KeyD')) drone.position.addScaledVector(right, v);
        if (k.has('KeyA')) drone.position.addScaledVector(right, -v);
        if (k.has('KeyE')) drone.position.y += v;
        if (k.has('KeyQ')) drone.position.y = Math.max(1, drone.position.y - v);
        // Controlled reconstruction frequency (4 Hz)
        state.scanTimer += dt;
        if (state.scanTimer > 0.25) { state.scanTimer = 0; scan(); }
      },
    });
  },
  unmount() {
    if (!ctx) return;
    ctx.offTheme?.();
    gsap.killTweensOf([ctx.drone.position, ctx.camera.position, ctx.controls.target, ctx.calPlane.rotation, ctx.state]);
    removeEventListener('keydown', ctx.onKey);
    removeEventListener('keyup', ctx.onKey);
    ctx.controls.dispose();
    ctx.rt.dispose();
    ctx.dMat.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
