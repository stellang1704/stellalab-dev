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
 * Shell fur: the rug top repeated in thin layers, each one keeping fewer, darker-rooted strands.
 * Uses a tileable soft-tuft heightfield with mipmaps + anisotropy + fwidth() smoothstep coverage
 * to avoid sub-pixel shimmering when orbiting the camera.
 */
function bend(material, t, thresh) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLean = { value: t };
    shader.uniforms.uThresh = { value: thresh };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uLean;\nuniform float uThresh;\nvoid main() {')
      .replace('#include <alphamap_fragment>', `
        vec2 cell = vAlphaMapUv;
        // Low-frequency rug-scale flow (not tile-scale) so pile lean and sheen never form a grid
        vec2 p = cell * 0.14;
        vec2 lean = vec2(sin(p.x * 2.1 + p.y * 1.3), cos(p.y * 1.7 - p.x * 1.5)) + 0.5 * vec2(sin(p.y * 4.3 - p.x * 2.7), cos(p.x * 3.9 + p.y * 2.1));
        vec2 uv1 = cell + lean * 0.008 * uLean * uLean;
        // Second sample rotated 37 deg at golden-ratio scale breaks any visible square tiling (zero extra fetches)
        vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8) * (uv1 * 0.618) + vec2(0.37, 0.61);
        float h1 = texture2D(alphaMap, uv1).g;
        float h2 = texture2D(alphaMap, uv2).g;
        float h = mix(h1, h2, 0.42);
        float w = max(0.06, fwidth(h) * 1.15);
        diffuseColor.a *= smoothstep(uThresh - w, uThresh + w, h);
        float tone = 0.5 + 0.5 * sin(p.x * 1.9 + sin(p.y * 1.4) * 1.6) * cos(p.y * 1.6 - sin(p.x * 1.2) * 1.4);
        diffuseColor.rgb *= (0.9 + 0.2 * h2) * (0.93 + 0.14 * tone) * mix(vec3(0.9), vec3(1.08, 1.03, 0.94), uLean);`);
  };
  material.customProgramCacheKey = () => 'fur-bend-aa2';
}

/** Tileable fine-pile heightfield using a jittered grid so no accidental clumps or holes tile visibly. */
function buildTuftMap(size = 256, grid = 72) {
  const field = new Float32Array(size * size).fill(0.14);
  let s = 1337;
  const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const step = size / grid;
  for (let gy = 0; gy < grid; gy += 1) {
    for (let gx = 0; gx < grid; gx += 1) {
      const cx = (gx + rand()) * step;
      const cy = (gy + rand()) * step;
      const r = 1.45 + rand() * 1.15;
      const h = 0.42 + rand() * 0.58;
      const rCeil = Math.ceil(r);
      const ix0 = Math.floor(cx);
      const iy0 = Math.floor(cy);
      for (let dy = -rCeil; dy <= rCeil; dy += 1) {
        for (let dx = -rCeil; dx <= rCeil; dx += 1) {
          const d = Math.hypot(ix0 + dx - cx, iy0 + dy - cy) / r;
          if (d >= 1) continue;
          const v = h * (1 - d * d);
          const idx = (((iy0 + dy) % size + size) % size) * size + (((ix0 + dx) % size + size) % size);
          if (v > field[idx]) field[idx] = v;
        }
      }
    }
  }
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < field.length; i += 1) {
    const c = Math.min(255, Math.round(field[i] * 255));
    rgba.set([c, c, c, 255], i * 4);
  }
  return new THREE.DataTexture(rgba, size, size);
}

export function createFur({ rug, aoMap = null, aoIntensity = 1, anisotropy = 4, layers = 16, length = 0.011, density = 0.16 }) {
  const box = new THREE.Box3().setFromObject(rug);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const alphaMap = buildTuftMap(256, 72);
  alphaMap.wrapS = alphaMap.wrapT = THREE.RepeatWrapping;
  alphaMap.repeat.set(size.x / density, size.z / density);
  alphaMap.magFilter = THREE.LinearFilter;
  alphaMap.minFilter = THREE.LinearMipmapLinearFilter;
  alphaMap.generateMipmaps = true;
  alphaMap.anisotropy = anisotropy;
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
    const thresh = 0.16 + 0.62 * t ** 0.8;
    const material = new THREE.MeshStandardMaterial({ alphaMap, alphaTest: 0.02, alphaToCoverage: true, roughness: 1, metalness: 0 });
    bend(material, t, thresh);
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
