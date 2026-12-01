import * as THREE from 'three';

/**
 * Surface of each arm model material per theme (linear colour): a graphite shell on the light page,
 * a silver shell on the dark one, with the mechanical parts contrasting either way.
 */
export const ARM_THEMES = {
  light: {
    M_Shell: { color: [0.045, 0.052, 0.066], metalness: 0.6, roughness: 0.38 },
    M_Metal: { color: [0.6, 0.61, 0.64], metalness: 0.96, roughness: 0.33 },
    M_Fixed: { color: [1, 1, 1], metalness: 0.65, roughness: 0.4 },
    M_Tool_Shell: { color: [0.045, 0.052, 0.066], metalness: 0.6, roughness: 0.38 },
    M_Tool_Jaw: { color: [0.45, 0.47, 0.5], metalness: 1, roughness: 0.3 },
  },
  dark: {
    M_Shell: { color: [0.57, 0.59, 0.62], metalness: 0.7, roughness: 0.38 },
    M_Metal: { color: [0.24, 0.25, 0.27], metalness: 0.96, roughness: 0.33 },
    M_Fixed: { color: [1, 1, 1], metalness: 0.65, roughness: 0.4 },
    M_Tool_Shell: { color: [0.022, 0.024, 0.03], metalness: 0.5, roughness: 0.45 },
    M_Tool_Jaw: { color: [0.022, 0.024, 0.03], metalness: 0.5, roughness: 0.45 },
  },
};

export function createStudioEnvScene() {
  const env = new THREE.Scene();
  // Soft mid-slate studio cyclorama prevents harsh dark-band reflections on curved chrome
  env.background = new THREE.Color(0x4a5468);
  const addPanel = (color, intensity, pos, size, rot = [0, 0, 0]) => {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    env.add(m);
  };
  // Broad, controlled studio softboxes for satin metal without blown-out glare
  addPanel(0xffffff, 1.55, [0, 7, 0.5], [14, 10], [Math.PI / 2, 0, 0]);
  addPanel(0xeef4ff, 1.05, [0, 2.5, 6.5], [14, 7], [0, Math.PI, 0]);
  addPanel(0xe6eefc, 0.98, [-6.5, 2.5, 2], [9, 7], [0, Math.PI * 0.5, 0]);
  addPanel(0xfaf4ec, 0.92, [6.5, 2.5, 2], [9, 7], [0, -Math.PI * 0.5, 0]);
  addPanel(0xc8dcff, 1.35, [-5.5, 3.5, -5.5], [9, 6], [0, Math.PI * 0.25, 0]);
  addPanel(0xdbe8ff, 1.15, [5.5, 3.2, -5.5], [9, 6], [0, -Math.PI * 0.25, 0]);
  addPanel(0x465062, 0.85, [0, -5, 0], [18, 18], [-Math.PI / 2, 0, 0]);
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
