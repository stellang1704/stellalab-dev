import * as THREE from 'three';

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
    rubber: new THREE.MeshStandardMaterial({ color: 0x1b1e24, metalness: 0.08, roughness: 0.76 }),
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
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    }),
    hole: new THREE.MeshBasicMaterial({ color: 0x06080b }),
    ruler: new THREE.MeshStandardMaterial({
      color: 0xa4b0c4,
      metalness: 0.55,
      roughness: 0.3,
      envMapIntensity: 1.2,
    }),
  };
}

/** Fresnel ghost glass (violet rim, no depth write) shared by every X-Ray arm mesh. */
let ghostMatsCache = null;

export function getGhostMats() {
  if (ghostMatsCache) return ghostMatsCache;
  const make = (base, rim) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(0x826df6) }, uBase: { value: base }, uRim: { value: rim } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uBase; uniform float uRim;
        varying vec3 vN; varying vec3 vV;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
          gl_FragColor = vec4(mix(vec3(0.05, 0.06, 0.09), uColor, f), uBase + uRim * f);
        }`,
    });
  ghostMatsCache = { shell: make(0.10, 0.55), inner: make(0.03, 0.22) };
  return ghostMatsCache;
}
