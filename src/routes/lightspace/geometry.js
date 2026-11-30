import * as THREE from 'three';
import { DEG2RAD } from '../../math/lightspaceMath.js';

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

/** One placeholder lightmap per lighting scenario, uploaded up front for instant switching. */
export function createLightmaps(renderer) {
  const lightmaps = {
    midday: makePlaceholderLightmap({ r: 0.96, g: 0.98, b: 1.0 }, 1.05),
    daylight: makePlaceholderLightmap({ r: 0.85, g: 0.92, b: 1.0 }, 0.9),
    golden: makePlaceholderLightmap({ r: 1.0, g: 0.72, b: 0.45 }, 0.75),
    night: makePlaceholderLightmap({ r: 1.0, g: 0.78, b: 0.55 }, 0.55),
  };
  Object.values(lightmaps).forEach((t) => renderer.initTexture(t));
  return lightmaps;
}

function withUv1(geometry) {
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());
  return geometry;
}

// ───────────────────────── scene ─────────────────────────
export function buildPenthouse(lightmaps) {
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

/** Random box skyline shown when city_env.glb is unavailable. */
export function buildCityFallback() {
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
  return city;
}

export function sunDirection(azDeg, elDeg) {
  const az = azDeg * DEG2RAD, el = elDeg * DEG2RAD;
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
}
