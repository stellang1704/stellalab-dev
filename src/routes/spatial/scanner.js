import * as THREE from 'three';
import { setRouteMetrics } from '../../core/telemetry.js';
import { getTheme } from '../../core/theme.js';
import { fmt } from '../../core/ui.js';
import { RMSE_NOTE, formatRmse, formatSpan } from './metricRows.js';
import {
  DEG2RAD,
  backProjectDepthBuffer,
  computeDepthStats,
  evaluateCalibration,
  intrinsicsFromFov,
  makeCalibrationPlane,
  noisyPointToPlaneRMSE,
  SENSOR_NOISE,
  opticalToRayDepth,
  rgbaReadbackToDepth,
  sampleSpectralColormap,
} from '../../math/spatialImagingMath.js';
import { CAL_CENTER_Y, CAL_DIST, LAYER_CAL, RES_PRESETS, SENSOR } from './constants.js';
import { depthMaterial, makePointCloudMaterial } from './pointShaders.js';

/**
 * The virtual depth sensor: renders linear depth into a float target, back-projects it into the
 * point cloud, feeds the 2D monitor and evaluates the calibration plane.
 * `excluded` meshes are hidden from the depth pass; `occluders` are forced visible for it.
 */
export function createScanner({ renderer, scene, rig, state, monitor, floorGrid, calPlane, excluded, occluders, setCalibrationPose, setTargetLabel }) {
  const { drone, sensor, frustum } = rig;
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
  // The same points again, only where a hologram surface hides them, so the model reads as glass:
  // clear in front, faint behind. Shares the cloud's uniforms and geometry.
  const GHOST_OPACITY = 0.3;
  const ghostMat = new THREE.ShaderMaterial({
    uniforms: { ...cloudMat.uniforms, uGhost: { value: GHOST_OPACITY } },
    vertexShader: cloudMat.vertexShader,
    fragmentShader: cloudMat.fragmentShader
      .replace('varying float vSweep;', 'varying float vSweep;\nuniform float uGhost;')
      .replace('#include <colorspace_fragment>', 'gl_FragColor.a *= uGhost;\n#include <colorspace_fragment>'),
    transparent: true,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
  });
  const ghost = new THREE.Points(cloudGeo, ghostMat);
  ghost.renderOrder = 4;
  ghost.frustumCulled = false;
  ghost.visible = false;
  scene.add(ghost);

  const rt = new THREE.WebGLRenderTarget(sensorW, sensorH, {
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
  });
  const dMat = depthMaterial();
  let rgba = new Float32Array(sensorW * sensorH * 4);
  let lastScanMs = 0;
  const drawMonitor = (stats) => monitor.draw(stats, { state, depth: depthBuf, width: sensorW, height: sensorH });

  let hologram = false;
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const syncCloudAppearance = (theme = getTheme()) => {
    const dark = theme === 'dark';
    const glowScan = dark && state.mode === 'scan';
    const nextBlend = glowScan ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (cloudMat.blending !== nextBlend) {
      cloudMat.blending = nextBlend;
      cloudMat.needsUpdate = true;
    }
    // Opaque-looking dots must occlude each other by distance, not by buffer order. Additive glow is order-independent.
    cloudMat.depthWrite = !glowScan;
    const base = state.mode === 'cal' ? 0.055 : glowScan ? 0.145 : 0.14;
    cloudMat.uniforms.uSize.value = Math.max(0.028, base * Math.pow(320 / sensorW, 0.65) * Math.pow(state.stride, 0.75));
    cloudMat.uniforms.uScale.value = renderer.domElement.height * 0.5 || 450;
    cloudMat.uniforms.uGlow.value = glowScan ? 1.0 : 0.0;
    cloudMat.uniforms.uInk.value = dark ? 0.0 : 1.0; // deeper dots stay legible on light backdrops
    cloudMat.uniforms.uOpacity.value = glowScan ? 0.48 : 0.96;
    cloudMat.uniforms.uTint.value.setHex(0xffffff);
    // A wrong-depth cloud bends behind the solid target and must stay visible.
    cloudMat.uniforms.uThroughTarget.value = state.wrongDepth ? 1.0 : 0.0;
    // Hologram preview: bigger, brighter points with a sweep travelling out from the sensor.
    const holo = hologram && state.mode === 'scan';
    if (holo) {
      cloudMat.uniforms.uSize.value *= dark ? 1.45 : 1.25;
      if (dark) cloudMat.uniforms.uOpacity.value = 0.8;
    }
    cloudMat.uniforms.uVivid.value = holo ? 1.0 : 0.0;
    cloudMat.uniforms.uSweepOn.value = holo && !reducedMotion ? 1.0 : 0.0;
    ghost.visible = holo;
    if (ghostMat.blending !== nextBlend) {
      ghostMat.blending = nextBlend;
      ghostMat.needsUpdate = true;
    }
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

  /** Colours the first `count` points by height. */
  const paint = (count) => {
    const holo = hologram && state.mode === 'scan';
    const maxH = state.mode === 'cal' ? 3.8 : 40.0;
    for (let i = 0; i < count; i++) {
      const y = ptBuf[i * 3 + 1];
      // The hologram starts the ramp at blue and ends at magenta, so low points do not vanish into the structure.
      sampleSpectralColormap(holo ? 0.3 + 0.55 * Math.min(Math.max(y / 28, 0), 1) : y / maxH, colBuf, i * 3);
    }
    cloudGeo.attributes.color.needsUpdate = true;
  };

  /** Depth pass → readback → back-projection. Pixel buffers are reused; nothing is allocated per pixel. */
  const scan = () => {
    const t0 = performance.now();
    drone.updateMatrixWorld(true);
    sensor.getWorldPosition(cloudMat.uniforms.uSensor.value);
    sensor.layers.set(state.mode === 'cal' ? LAYER_CAL : 0);
    frustum.group.scale.setScalar(state.mode === 'cal' ? state.calDist : 18.0);
    syncCloudAppearance();

    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const hidden = [cloud, ghost, frustum.group, drone, floorGrid, ...excluded];
    const prevVis = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const prevGt = occluders.map((o) => o.visible);
    occluders.forEach((o) => (o.visible = true));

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
    occluders.forEach((o, i) => (o.visible = prevGt[i]));

    rgbaReadbackToDepth(rgba, sensorW, sensorH, 0, depthBuf);
    if (state.mode === 'cal' && state.wrongDepth) opticalToRayDepth(depthBuf, K);
    const { count } = backProjectDepthBuffer(depthBuf, K, sensor.matrixWorld.elements, {
      stride: state.stride,
      maxDepth: SENSOR.far * 0.99,
      out: ptBuf,
    });
    paint(count);
    cloudGeo.setDrawRange(0, count);
    cloudGeo.attributes.position.needsUpdate = true;
    state.lastCount = count;

    const stats = computeDepthStats(depthBuf, SENSOR.far * 0.99);
    drawMonitor(stats);
    lastScanMs = performance.now() - t0;
    return { count };
  };

  const calibrate = (tiltDeg = state.tilt) => {
    state.tilt = tiltDeg;
    const center = [0, CAL_CENTER_Y, CAL_DIST - state.calDist]; // the sensor stays put; the target moves
    calPlane.rotation.set(0, tiltDeg * DEG2RAD, 0);
    calPlane.position.fromArray(center);
    calPlane.updateMatrixWorld(true);
    setTargetLabel(state.calDist, tiltDeg);
    setCalibrationPose();
    const plane = makeCalibrationPlane({ width: 4, height: 3, center, tiltDeg });
    cloudMat.uniforms.uTargetCenter.value.fromArray(center);
    cloudMat.uniforms.uTargetNormal.value.fromArray(plane.normal);
    const { count } = scan();
    const ev = evaluateCalibration(ptBuf, count, plane, K, state.calDist, state.stride);
    // Clean numbers stay as they are; noise only adds a second RMSE from a noisy copy of the same depth.
    ev.noisyRmse = state.noise
      ? noisyPointToPlaneRMSE(depthBuf, K, sensor.matrixWorld.elements, plane, { stride: state.stride, maxDepth: SENSOR.far * 0.99 })
      : null;
    state.calib.live = ev;
    // The exported 0° and 30° references are only updated by correct runs at the reference distance.
    if (state.calDist === CAL_DIST && !state.wrongDepth) state.calib[tiltDeg] = ev;
    return ev;
  };

  const renderMetrics = () => {
    const e = state.calib.live;
    if (!e) return;
    const tol = 2 * e.footprint;
    const resolution = [Math.round(sensorW / state.stride), Math.round(sensorH / state.stride)];
    const cls = (v, th) => (v <= th ? 'pass' : 'fail');
    const note = state.wrongDepth ? '<tr><td colspan="2" class="muted">Ray length fed as depth: the flat target bends</td></tr>' : '';
    document.getElementById('si-metrics').innerHTML = `
      <tr><td colspan="2" class="muted">${state.calDist.toFixed(1)} m · ${state.tilt}° · ${e.count} pts · ${e.stride ?? 1}x · footprint ${fmt(e.footprint, 4)} m</td></tr>
      <tr><td>point-to-plane RMSE${e.noisyRmse == null ? '' : ' (clean)'}</td><td class="${cls(e.rmse, 1e-4)}">${formatRmse(e.rmse)}</td></tr>${e.noisyRmse == null ? '' : `
      <tr><td>point-to-plane RMSE (noisy)</td><td>${formatRmse(e.noisyRmse)}</td></tr>`}
      <tr><td>ΔX (truth 4.0 m)</td><td class="${cls(e.errX, tol)}">${formatSpan({ measured: e.dX, truth: 4, footprint: e.footprint, resolution })}</td></tr>
      <tr><td>ΔY (truth 3.0 m)</td><td class="${cls(e.errY, tol)}">${formatSpan({ measured: e.dY, truth: 3, footprint: e.footprint, resolution })}</td></tr>
      <tr><td colspan="2" class="muted">${e.noisyRmse == null ? RMSE_NOTE : `Clean: ${RMSE_NOTE.charAt(0).toLowerCase()}${RMSE_NOTE.slice(1)} Noisy: seeded Gaussian depth noise, sigma = ${SENSOR_NOISE.k.toExponential(1)}·z², plus ${SENSOR_NOISE.step * 1000} mm (${SENSOR_NOISE.bits}-bit) quantization.`} Lateral error is bounded by the pixel footprint, which shrinks as resolution grows.</td></tr>${note}`;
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

  return {
    get lastScanMs() {
      return lastScanMs;
    },
    /** Hides the current cloud until the next scan. */
    clear() {
      cloudGeo.setDrawRange(0, 0);
      state.lastCount = 0;
    },
    syncCloudAppearance,
    setHologram(on) {
      if (on === hologram) return;
      hologram = on;
      syncCloudAppearance();
      paint(state.lastCount);
    },
    /** Advances the sweep: one pass out to 90 m every 2.6 s. */
    animate(dt) {
      cloudMat.uniforms.uSweep.value = (cloudMat.uniforms.uSweep.value + dt * 35) % 90;
    },
    setResolution: setSensorResolution,
    scan,
    calibrate,
    renderMetrics,
    redrawMonitor: () => drawMonitor(computeDepthStats(depthBuf, SENSOR.far * 0.99)),
    dispose() {
      rt.dispose();
      dMat.dispose();
      ghostMat.dispose();
    },
  };
}
