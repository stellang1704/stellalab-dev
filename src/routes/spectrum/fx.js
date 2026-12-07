import * as THREE from 'three';

/** Effects that exist only on the web: the sun shaft through the window with floating dust, and a shell-fur layer over the rug. */

const neutralWhite = new THREE.Color(1, 1, 1); // the light shaft takes no colour of its own: the chosen source colours the surfaces

/**
 * A light shaft: the window opening extruded along the sun direction. Faces fade towards their silhouette (a volume has no hard edge)
 * and along the beam, and a slow drifting pattern keeps it alive. Additive, so it only ever adds light.
 */
export function createShaft({ corners, direction, length, strength }) {
  const ends = corners.map((c) => c.clone().addScaledVector(direction, length));
  const position = [];
  const along = [];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const quad = [[corners[i], 0], [corners[j], 0], [ends[j], 1], [corners[i], 0], [ends[j], 1], [ends[i], 1]];
    for (const [p, t] of quad) { position.push(p.x, p.y, p.z); along.push(t); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geometry.computeVertexNormals(); // flat: every face has its own three vertices
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColour: { value: neutralWhite }, uStrength: { value: strength } },
    vertexShader: `
      attribute float along; varying float vAlong; varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vAlong = along; vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColour; uniform float uStrength;
      varying float vAlong; varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(cameraPosition - vWorld)));
        float fade = smoothstep(0.0, 0.1, vAlong) * (1.0 - smoothstep(0.45, 1.0, vAlong));
        float near = smoothstep(1.2, 3.5, length(cameraPosition - vWorld)); // never a veil over what is close to the camera
        float drift = 0.8 + 0.2 * sin(dot(vWorld, vec3(2.3, 3.1, 1.7)) + uTime * 0.35) * sin(dot(vWorld, vec3(1.1, -2.7, 2.9)) - uTime * 0.23);
        gl_FragColor = vec4(uColour * uStrength * pow(facing, 1.6) * fade * drift * near, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** Dust motes drifting inside the shaft: soft round sprites that twinkle and wander on a slow loop. */
export function createDust({ corners, direction, length, count = 500, size = 2.2 }) {
  const position = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    const u = Math.random();
    const v = Math.random();
    const t = Math.random() * 0.7;
    p.copy(corners[0]).lerp(corners[1], u).addScaledVector(corners[3].clone().sub(corners[0]), v).addScaledVector(direction, t * length);
    position.set([p.x, p.y, p.z], i * 3);
    phase[i] = Math.random() * 6.283;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uSize: { value: size } },
    vertexShader: `
      attribute float phase; uniform float uTime; uniform float uScale; uniform float uSize; varying float vGlow;
      void main() {
        vec3 q = position + 0.06 * vec3(sin(uTime * 0.21 + phase * 3.0), sin(uTime * 0.17 + phase * 5.0), cos(uTime * 0.19 + phase * 2.0));
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        vGlow = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 0.9 + phase * 7.0));
        gl_PointSize = uSize * uScale * (1.6 / -mv.z) * (0.6 + 0.8 * fract(phase * 13.0));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vec3(1.0) * 1.6 * a * a * vGlow, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

/**
 * Shell fur: the rug top repeated in thin layers, each one keeping fewer, darker-rooted strands (alpha test on a noise map).
 * Every layer has its own material so the spectral demo can recolour them with the rug (`paint`).
 */
/** Strands lean: each layer shifts the strand pattern along a direction that changes slowly over the rug and grows towards the tip. */
function bend(material, t) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLean = { value: t };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uLean;\nvoid main() {')
      .replace('#include <alphamap_fragment>', `
        vec2 cell = vAlphaMapUv;
        vec2 lean = vec2(sin(cell.x * 1.7 + cell.y * 0.9), cos(cell.y * 1.3 - cell.x * 1.1)) + 0.5 * vec2(sin(cell.y * 6.1), cos(cell.x * 5.3));
        diffuseColor.a *= texture2D(alphaMap, cell + lean * 0.012 * uLean * uLean).g;
        // every strand its own tone, soft patches over the rug, lighter and warmer tips: without this the pile reads as one flat colour
        float strand = texture2D(alphaMap, cell + vec2(0.37, 0.61)).g;
        float tone = 0.5 + 0.5 * sin(cell.x * 2.3 + sin(cell.y * 1.7) * 2.0) * sin(cell.y * 1.9 + cell.x * 0.8);
        diffuseColor.rgb *= (0.8 + 0.4 * strand) * (0.9 + 0.2 * tone) * mix(vec3(0.9), vec3(1.08, 1.03, 0.94), uLean);`);
  };
  material.customProgramCacheKey = () => 'fur-bend';
}

export function createFur({ rug, aoMap = null, aoIntensity = 1, layers = 40, length = 0.016, density = 0.2 }) {
  const box = new THREE.Box3().setFromObject(rug);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const noise = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i += 1) {
    const r = Math.floor(Math.random() * 256);
    noise.set([r, r, r, 255], i * 4);
  }
  const alphaMap = new THREE.DataTexture(noise, 128, 128);
  alphaMap.wrapS = alphaMap.wrapT = THREE.RepeatWrapping;
  alphaMap.repeat.set(size.x / density, size.z / density);
  alphaMap.magFilter = THREE.NearestFilter; // mipmaps would average the random strands to grey and flatten the pile
  alphaMap.minFilter = THREE.NearestFilter;
  alphaMap.needsUpdate = true;
  // the rug's AO is baked for glTF UVs (v from the top, the plane's v runs from the bottom) and on uv set 1: this copy fits the plane
  const aoMapCopy = aoMap ? aoMap.clone() : null;
  if (aoMapCopy) { aoMapCopy.channel = 0; aoMapCopy.flipY = true; aoMapCopy.needsUpdate = true; }
  const group = new THREE.Group();
  const shells = [];
  const geometry = new THREE.PlaneGeometry(size.x, size.z);
  geometry.rotateX(-Math.PI / 2);
  for (let i = 0; i < layers; i += 1) {
    const t = (i + 1) / layers;
    const material = new THREE.MeshStandardMaterial({ alphaMap, alphaTest: 0.1 + 0.85 * t ** 0.6, alphaToCoverage: true, roughness: 1, metalness: 0 }); // coverage (the target is multisampled) softens the sawtooth edge of the strands
    bend(material, t);
    if (aoMap) { material.aoMap = aoMapCopy; material.aoMapIntensity = aoIntensity; }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(centre.x, box.max.y + length * t, centre.z);
    mesh.receiveShadow = true;
    group.add(mesh);
    shells.push({ material, shade: 0.42 + 0.58 * t });
  }
  return {
    group,
    /** colour: [r, g, b] in display sRGB 0-255 */
    /** Keep every `step`-th layer: fewer shells, less fill work (the top layer always stays). */
    setDetail(step) {
      group.children.forEach((mesh, i) => { mesh.visible = (layers - 1 - i) % step === 0; });
    },
    paint(colour) {
      for (const { material, shade } of shells) material.color.setRGB((colour[0] / 255) * shade, (colour[1] / 255) * shade, (colour[2] / 255) * shade, THREE.SRGBColorSpace);
    },
    dispose() {
      alphaMap.dispose();
      aoMapCopy?.dispose();
      geometry.dispose();
      shells.forEach(({ material }) => material.dispose());
    },
  };
}
