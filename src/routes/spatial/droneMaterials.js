import * as THREE from 'three';
import { createNoiseSurfaceMaps } from '../../three/surfaceMaps.js';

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

/** PBR materials for drone.glb plus the motion-blur disc shared by its rotors. */
export function createDroneMaterials() {
  const rotorBlurTex = makeRotorBlurTexture();
  const rotorBlurMat = new THREE.MeshBasicMaterial({
    map: rotorBlurTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rotorBlurGeo = new THREE.CircleGeometry(0.165, 28);
  rotorBlurGeo.rotateX(-Math.PI / 2);

  const droneSurfaceMaps = createNoiseSurfaceMaps({
    seed: 0x51e11a, octaves: [[24, 0.24], [56, 0.18]], grain: 0.16, scratches: 180, scratchLength: [8, 24],
    roughness: [196, 34], normalStrength: 0.55, repeat: 4,
  });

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

  return {
    droneMats,
    rotorBlurMat,
    rotorBlurGeo,
    textures: [rotorBlurTex, droneSurfaceMaps.normalMap, droneSurfaceMaps.roughnessMap],
  };
}
