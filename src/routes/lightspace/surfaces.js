import * as THREE from 'three';
import { HEATMAP_REF } from './constants.js';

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

/**
 * Tracks the penthouse meshes currently on screen (GLB or fallback) together with their
 * baked and clay-heatmap materials.
 */
export function createSurfaces(lightmaps, fallbackCeiling) {
  const meshes = [];
  const materials = new Set();
  const originals = new Map();
  const clays = new Map();
  const uniforms = { uRefScale: { value: HEATMAP_REF } };
  let ceiling = fallbackCeiling;
  let walkMeshes = [];

  const register = (list, { fromGlb = false } = {}) => {
    // A retry re-registers meshes: drop the previous overlay materials first.
    for (const [m, original] of originals) m.material = original;
    for (const m of clays.values()) m.dispose();
    meshes.length = 0;
    originals.clear();
    clays.clear();
    materials.clear();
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
      if (m.material) materials.add(m.material);
      if (m.name.startsWith('NoLM_')) continue;
      m.material.aoMap = null;
      m.material.lightMap = lightmaps.daylight;
      m.material.lightMapIntensity = 1;
      m.material.needsUpdate = true;
      const clay = makeClayHeatmapMaterial(m.material, uniforms);
      materials.add(clay);
      meshes.push(m);
      originals.set(m, m.material);
      clays.set(m, clay);
    }
    if (!walkMeshes.length) {
      walkMeshes = list.filter((m) => m.name === 'Floor' || m.name === 'Mezzanine slab' || m.name === 'Balcony');
    }
  };

  return {
    meshes,
    get ceiling() {
      return ceiling;
    },
    get walkMeshes() {
      return walkMeshes;
    },
    register,
    applyLightmap(scenarioId) {
      for (const m of meshes) {
        originals.get(m).lightMap = lightmaps[scenarioId];
        clays.get(m).lightMap = lightmaps[scenarioId];
      }
    },
    showHeatmap(on) {
      for (const m of meshes) m.material = on ? clays.get(m) : originals.get(m);
    },
    setClippingPlanes(planes) {
      for (const material of materials) material.clippingPlanes = planes;
    },
    aoMapsCleared: () => meshes.every((m) => originals.get(m).aoMap === null && clays.get(m).aoMap === null),
    dispose() {
      for (const m of clays.values()) m.dispose();
    },
  };
}
