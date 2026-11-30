import * as THREE from 'three';

/**
 * Procedural bead-blast noise plus micro-scratches, as tileable normal and roughness maps.
 * Deterministic for a given seed. `octaves` is a list of [gridSize, amplitude].
 */
export function createNoiseSurfaceMaps({ seed, octaves, grain, scratches, scratchLength: [minLength, lengthRange], roughness: [roughMin, roughGain], normalStrength, repeat, size = 256 }) {
  const height = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  const normData = new Uint8Array(size * size * 4);
  let state = seed;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const addTileableNoise = (gridSize, amp) => {
    const g = new Float32Array(gridSize * gridSize);
    for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * gridSize;
      const y0 = Math.floor(gy) % gridSize;
      const y1 = (y0 + 1) % gridSize;
      const fy = gy - Math.floor(gy);
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * gridSize;
        const x0 = Math.floor(gx) % gridSize;
        const x1 = (x0 + 1) % gridSize;
        const fx = gx - Math.floor(gx);
        const sx = fx * fx * (3 - 2 * fx);
        const v0 = g[y0 * gridSize + x0] * (1 - sx) + g[y0 * gridSize + x1] * sx;
        const v1 = g[y1 * gridSize + x0] * (1 - sx) + g[y1 * gridSize + x1] * sx;
        height[y * size + x] += (v0 * (1 - sy) + v1 * sy) * amp;
      }
    }
  };
  for (const [gridSize, amp] of octaves) addTileableNoise(gridSize, amp);
  for (let i = 0; i < height.length; i++) height[i] += (rand() - 0.5) * grain;

  // Light randomized micro-scratches (no uniform rings)
  for (let s = 0; s < scratches; s++) {
    const x = rand() * size;
    const y = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = minLength + rand() * lengthRange;
    const depth = (rand() > 0.5 ? 1 : -1) * (0.04 + rand() * 0.08);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    for (let t = 0; t < len; t++) {
      const px = ((Math.round(x + dx * t) % size) + size) % size;
      const py = ((Math.round(y + dy * t) % size) + size) % size;
      height[py * size + px] += depth * Math.sin((t / len) * Math.PI);
    }
  }

  for (let i = 0; i < height.length; i++) {
    const rv = Math.max(roughMin, Math.min(248, Math.round(224 + height[i] * roughGain)));
    const o = i * 4;
    roughData[o] = rv;
    roughData[o + 1] = rv;
    roughData[o + 2] = rv;
    roughData[o + 3] = 255;
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * normalStrength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * normalStrength;
      const len = Math.hypot(-dx, -dy, 1);
      const o = (y * size + x) * 4;
      normData[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normData[o + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      normData[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normData[o + 3] = 255;
    }
  }
  const makeTex = (data) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.repeat.set(repeat, repeat);
    tex.needsUpdate = true;
    return tex;
  };
  return { normalMap: makeTex(normData), roughnessMap: makeTex(roughData) };
}
