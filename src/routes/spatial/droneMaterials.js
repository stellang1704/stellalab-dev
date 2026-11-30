import * as THREE from 'three';
import { createNoiseSurfaceMaps } from '../../three/surfaceMaps.js';

/** Material key for a drone.glb mesh, taken from its name prefix (see the notes inside drone_v2.blend). */
export function droneMaterialKey(name) {
  if (name === 'Gimbal_Yaw') return 'frame';
  const prefix = name.split('_')[0].toLowerCase();
  return ['carbon', 'frame', 'gimbal', 'glass', 'led', 'metal', 'rotor', 'rubber'].includes(prefix) ? prefix : 'body';
}

function makeRotorBlurTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  const cx = s / 2;
  const grad = g.createRadialGradient(cx, cx, 8, cx, cx, cx - 2);
  // White with varying alpha; theme.js tints it
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.10)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.12)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tileable 2×2 twill weave: a greyscale albedo and the matching normal map. */
function makeCarbonWeaveMaps(repeat) {
  const size = 128;
  const tow = 16;
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = (Math.floor(x / tow) + Math.floor(y / tow)) % 4 < 2;
      const across = (((warp ? x : y) % tow) + 0.5) / tow;
      const shade = Math.round(255 * (warp ? 1 : 0.55) * (0.55 + 0.45 * Math.sin(Math.PI * across)));
      const slope = -0.6 * Math.cos(Math.PI * across); // each tow is rounded across its width
      const len = Math.hypot(slope, 1);
      const o = (y * size + x) * 4;
      color.set([shade, shade, shade, 255], o);
      normal.set([
        Math.round((((warp ? slope : 0) / len) * 0.5 + 0.5) * 255),
        Math.round((((warp ? 0 : slope) / len) * 0.5 + 0.5) * 255),
        Math.round(((1 / len) * 0.5 + 0.5) * 255),
        255,
      ], o);
    }
  }
  const makeTex = (data, colorSpace) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: makeTex(color, THREE.SRGBColorSpace), normalMap: makeTex(normal, THREE.NoColorSpace) };
}

/**
 * PBR materials for drone.glb plus the motion-blur disc shared by its rotors.
 * Theme-dependent colours are set by theme.js. UVs are in metres, so `repeat` is tiles per metre.
 */
export function createDroneMaterials() {
  const rotorBlurTex = makeRotorBlurTexture();
  const rotorBlurMat = new THREE.MeshBasicMaterial({
    map: rotorBlurTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rotorBlurGeo = new THREE.CircleGeometry(0.175, 40);
  rotorBlurGeo.rotateX(-Math.PI / 2);

  const grain = createNoiseSurfaceMaps({
    seed: 0x51e11a, octaves: [[24, 0.24], [56, 0.18]], grain: 0.16, scratches: 180, scratchLength: [8, 24],
    roughness: [196, 34], normalStrength: 0.55, repeat: 8,
  });
  const weave = makeCarbonWeaveMaps(30);
  const surface = (strength) => ({
    roughnessMap: grain.roughnessMap,
    normalMap: grain.normalMap,
    normalScale: new THREE.Vector2(strength, strength),
  });

  const droneMats = {
    // Pearl paint: a glossy clear coat with a faint colour shift
    body: new THREE.MeshPhysicalMaterial({
      roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.07,
      iridescence: 0.18, iridescenceIOR: 1.3, ...surface(0.025),
    }),
    carbon: new THREE.MeshPhysicalMaterial({
      ...weave, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.38, metalness: 0.35,
      clearcoat: 1, clearcoatRoughness: 0.05,
    }),
    frame: new THREE.MeshPhysicalMaterial({
      roughness: 0.48, metalness: 0.35, clearcoat: 0.18, clearcoatRoughness: 0.3, ...surface(0.08),
    }),
    metal: new THREE.MeshPhysicalMaterial({ roughness: 0.28, metalness: 0.95, ...surface(0.06) }),
    gimbal: new THREE.MeshPhysicalMaterial({
      roughness: 0.34, metalness: 0.8, clearcoat: 0.35, clearcoatRoughness: 0.2, ...surface(0.04),
    }),
    rubber: new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...surface(0.1) }),
    blur: rotorBlurMat,
    // Coated optics: near-black glass with a blue-violet interference sheen
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x03050a, roughness: 0.03, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02,
      iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [260, 420],
    }),
    rotor: new THREE.MeshPhysicalMaterial({
      roughness: 0.22, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.12, transparent: true,
    }),
    led: new THREE.MeshStandardMaterial({ roughness: 0.15 }),
  };

  return {
    droneMats,
    rotorBlurGeo,
    textures: [rotorBlurTex, grain.normalMap, grain.roughnessMap, weave.map, weave.normalMap],
  };
}
