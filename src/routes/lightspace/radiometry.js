import * as THREE from 'three';
import { disposeObject } from '../../core/SceneManager.js';
import { DEG2RAD, compareTrend, fitPowerLawExponent, lambertRadiance } from '../../math/lightspaceMath.js';

// ───────────────────────── PointLight 1/d² · cos θ test ─────────────────────────
/**
 * Renders a white Lambert receiver lit by a single PointLight(decay 2, distance 0) into a
 * FloatType render target and reads back the centre pixel in LINEAR space (no tone mapping).
 */
export function runPointLightTest(renderer) {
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
