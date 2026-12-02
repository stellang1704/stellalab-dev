import * as THREE from 'three';
import { disposeObject } from '../../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../../core/assets.js';
import { collectTriangles, moveWithCollision, surfaceBelow } from './collision.js';
import { DIORAMA_CLIP_PLANES, SECTOR_LIST } from './constants.js';
import { createHologramLayer } from './hologram.js';

/** Matte architectural maquette material: real world-space lighting, soft shadows, and optional box clipping. */
function makeMaquetteMaterial(colorHex, { roughness = 0.88, metalness = 0.04, envMapIntensity = 0.38, clippingPlanes = null } = {}) {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness,
    metalness,
    envMapIntensity,
    fog: false,
    clippingPlanes: clippingPlanes || [],
    clipShadows: Boolean(clippingPlanes),
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
}

/**
 * The four sector maquettes: loading, matte materials, traffic mixers, drone collision and which
 * meshes take part in the depth pass (`occluders`) or are hidden from it (appended to `excluded`).
 */
export function createDioramas(scene, excluded) {
  const dioramaRoot = new THREE.Group();
  dioramaRoot.visible = false;
  scene.add(dioramaRoot);
  const sectorMats = {
    plinth: makeMaquetteMaterial(0x131720, { roughness: 0.92, metalness: 0.04, envMapIntensity: 0.3 }),
    terrain: makeMaquetteMaterial(0x1b212e, { roughness: 0.90, metalness: 0.03, envMapIntensity: 0.32 }),
    water: makeMaquetteMaterial(0x10293d, { roughness: 0.68, metalness: 0.02, envMapIntensity: 0.18 }),
    struct: makeMaquetteMaterial(0x252d3d, { roughness: 0.84, metalness: 0.04, envMapIntensity: 0.36 }),
    landmark: makeMaquetteMaterial(0x323844, { roughness: 0.74, metalness: 0.06, envMapIntensity: 0.42 }),
    anim: makeMaquetteMaterial(0xc48b3b, { roughness: 0.48, metalness: 0.25, envMapIntensity: 0.65, clippingPlanes: DIORAMA_CLIP_PLANES }),
  };
  const occluders = [];
  const visuals = [];
  const groups = new Map();
  const mixers = new Map();
  const solids = new Map(); // static triangles per sector; moving traffic is not an obstacle
  const hologram = createHologramLayer(excluded);
  let hologramLook = [false, true]; // [on, dark], re-applied to sectors that finish loading later

  const layerRules = [
    { prefix: 'Plinth_', mat: sectorMats.plinth, occlude: false },
    { prefix: 'Terrain_', mat: sectorMats.terrain, occlude: true },
    { prefix: 'Water_', mat: sectorMats.water, occlude: true },
    { prefix: 'Anim_', mat: sectorMats.anim, occlude: true },
    { prefix: 'Landmark_', mat: sectorMats.landmark, occlude: true },
    { prefix: 'Util_', mat: sectorMats.landmark, occlude: true },
  ];
  const defaultLayerRule = { mat: sectorMats.struct, occlude: true };

  const applyHologramGroundTruth = (group, sectorId) => {
    const meshes = [];
    const obstacles = [];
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
      m.castShadow = !name.startsWith('Water_') && !name.startsWith('Plinth_');
      m.receiveShadow = true;
      m.userData.castsShadow = m.castShadow;
      (rule.occlude ? occluders : excluded).push(m);
      visuals.push(m);
      if (!name.startsWith('Anim_')) obstacles.push(m);
      hologram.add(m);
    }
    solids.set(sectorId, collectTriangles(obstacles));
  };

  const loadSector = (meta, deps) =>
    loadGlbWithRetry(deps.loader, meta.url, { isAlive: deps.isAlive })
      .then((gltf) => {
        if (!deps.isAlive()) { disposeObject(gltf.scene); return; }
        applyHologramGroundTruth(gltf.scene, meta.id);
        hologram.set(...hologramLook);
        if (gltf.animations?.length) {
          const mixer = new THREE.AnimationMixer(gltf.scene);
          for (const clip of gltf.animations) mixer.clipAction(clip).play();
          mixers.set(meta.id, mixer);
        }
        groups.set(meta.id, gltf.scene);
        dioramaRoot.add(gltf.scene);
        deps.onLoaded(meta);
      })
      .catch(() => {
        if (deps.isAlive()) showAssetRetryBanner(deps.root, `${meta.shortLabel} model`, () => loadSector(meta, deps));
      });

  return {
    materials: sectorMats,
    occluders,
    mixer: (sectorId) => mixers.get(sectorId),
    /** Moves the drone by `delta`, stopping at the sector's geometry. */
    moveDrone(sectorId, position, delta) {
      moveWithCollision(position, delta, solids.get(sectorId) || []);
    },
    surfaceBelow: (sectorId, point, normal) => surfaceBelow(point, solids.get(sectorId) || [], normal),
    loadAll(deps) {
      for (const meta of SECTOR_LIST) loadSector(meta, deps);
    },
    setHologram(on, dark) {
      hologramLook = [on, dark];
      hologram.set(on, dark);
    },
    setGroundTruthVisible(visible) {
      for (const o of visuals) o.visible = visible;
    },
    show(sectorId, inScan) {
      dioramaRoot.visible = inScan && groups.has(sectorId);
      for (const [id, group] of groups) group.visible = id === sectorId;
    },
    dispose() {
      for (const mixer of mixers.values()) mixer.stopAllAction();
      mixers.clear();
      hologram.dispose();
    },
  };
}
