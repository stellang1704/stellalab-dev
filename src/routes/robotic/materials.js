import * as THREE from 'three';

/**
 * Surface of each arm model material per theme (linear colour): a graphite shell on the light page,
 * a silver shell on the dark one, with the mechanical parts contrasting either way.
 */
export const ARM_THEMES = {
  light: {
    M_Shell: { color: [0.125, 0.132, 0.145], metalness: 1, roughness: 0.38 },
    M_Metal: { color: [0.66, 0.67, 0.7], metalness: 1, roughness: 0.26 },
    M_Fixed: { color: [1, 1, 1], metalness: 0.7, roughness: 0.38 },
    M_Tool_Shell: { color: [0.125, 0.132, 0.145], metalness: 1, roughness: 0.38 },
    M_Tool_Jaw: { color: [0.52, 0.54, 0.58], metalness: 1, roughness: 0.28 },
  },
  dark: {
    M_Shell: { color: [0.92, 0.9, 0.86], metalness: 1, roughness: 0.34 },
    M_Metal: { color: [0.24, 0.25, 0.27], metalness: 1, roughness: 0.3 },
    M_Fixed: { color: [1, 1, 1], metalness: 0.7, roughness: 0.38 },
    M_Tool_Shell: { color: [0.12, 0.125, 0.14], metalness: 1, roughness: 0.38 },
    M_Tool_Jaw: { color: [0.12, 0.125, 0.14], metalness: 1, roughness: 0.38 },
  },
};

/** Copper windings (linear colour, deeper than bare copper so the white strip lights do not wash it out). */
const COPPER = { color: [0.82, 0.33, 0.13], roughness: 0.24 };

/**
 * Wiring shares one material with the black fixed parts, to stay inside the draw call budget, and is told
 * apart by its orange vertex colour. This gives those fragments the surface of polished copper.
 */
export function polishCopper(material) {
  material.onBeforeCompile = (shader) => {
    const surface = (chunk, code) => {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    surface('color_fragment', `float copper = step(0.3, vColor.r) * step(vColor.b * 3.0, vColor.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${COPPER.color.join(', ')}), copper);`);
    surface('roughnessmap_fragment', `roughnessFactor = mix(roughnessFactor, ${COPPER.roughness}, copper);`);
    surface('metalnessmap_fragment', 'metalnessFactor = mix(metalnessFactor, 1.0, copper);');
  };
  material.customProgramCacheKey = () => 'polished-copper';
}

export function createStudioEnvScene() {
  const env = new THREE.Scene();
  // Metal only reads as metal when its surroundings have contrast: a dim room with a few hard-edged lamps.
  env.background = new THREE.Color(0x343b49);
  const addPanel = (color, intensity, pos, size) => {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  // Overhead softbox and a bright horizon band
  addPanel(0xffffff, 2.3, [0.5, 7, 0.5], [8, 5]);
  addPanel(0xdfe8fb, 0.9, [0, 1.2, -7.5], [16, 1.6]);
  // Tall strip lights draw the long highlights down tubes and link edges
  addPanel(0xffffff, 3.4, [6.5, 2.6, 2.6], [0.9, 7]);
  addPanel(0xeef4ff, 2.6, [2.2, 2.8, 6.8], [0.7, 7]);
  addPanel(0xc8dcff, 3.0, [-6.2, 2.8, -3.4], [1.1, 7]);
  addPanel(0xfff1e2, 1.6, [3.6, 2.4, -6.4], [1.6, 6]);
  // Broad, weak fills keep shadowed faces from going black
  addPanel(0xe6eefc, 0.8, [-7, 2, 3.5], [8, 5]);
  addPanel(0xfaf4ec, 0.7, [4, 1, 7], [9, 3]);
  addPanel(0x56627a, 0.9, [0, -5, 0], [18, 18]);
  return env;
}

export function createPbrMaterials({ normalMap, roughnessMap }) {
  return {
    shell: new THREE.MeshPhysicalMaterial({
      color: 0xcbd2dc,
      metalness: 0.42,
      roughness: 0.3,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.055, 0.055),
      clearcoat: 0.2,
      clearcoatRoughness: 0.26,
      envMapIntensity: 1.15,
    }),
    gear: new THREE.MeshStandardMaterial({
      color: 0x242933,
      metalness: 0.88,
      roughness: 0.28,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.075, 0.075),
      envMapIntensity: 1.4,
    }),
    chrome: new THREE.MeshPhysicalMaterial({
      color: 0x9aa6ba,
      metalness: 0.86,
      roughness: 0.3,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.035, 0.035),
      clearcoat: 0.1,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.92,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xd97d45,
      metalness: 0.88,
      roughness: 0.24,
      normalMap,
      normalScale: new THREE.Vector2(0.045, 0.045),
      envMapIntensity: 1.35,
    }),
    table: new THREE.MeshPhysicalMaterial({
      color: 0x202631,
      metalness: 0.48,
      roughness: 0.4,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.05, 0.05),
      clearcoat: 0.1,
      clearcoatRoughness: 0.35,
      envMapIntensity: 1.25,
    }),
  };
}
