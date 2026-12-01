import * as THREE from 'three';
import { DIORAMA_CLIP_PLANES } from './constants.js';

// Drawn after the point cloud (renderOrder 3), so points show through the glass.
const ORDER = { prepass: 10, glass: 11, edges: 12 };

/**
 * Look per mesh-name prefix, as [colour, edge opacity] per theme, plus the crease angle that makes an edge.
 * Dark adds light on black; light draws graphite ink on paper so the colour stays with the point cloud.
 */
const STYLES = {
  Plinth_: { dark: [0x2b5b84, 0.55], light: [0x52525b, 0.55], angle: 22 },
  Terrain_: { dark: [0x2b8fb0, 0.12], light: [0x5f5f69, 0.14], angle: 18, contours: true },
  Water_: { dark: [0x1bd7ff, 0.45], light: [0x4f7488, 0.6], angle: 22 },
  Anim_: { dark: [0xffb84d, 0.95], light: [0xc2660a, 0.95], angle: 22, fill: 0.22, clipped: true },
  // Landmarks stand out by darker ink on light: a violet would read as scanned points.
  Landmark_: { dark: [0x826df6, 0.6], light: [0x18181b, 0.85], angle: 22, floors: true },
  Util_: { dark: [0x826df6, 0.6], light: [0x4b4b55, 0.6], angle: 22 },
  Struct_: { dark: [0x38d6ff, 0.4], light: [0x3a3a42, 0.5], angle: 22, floors: true },
};

function makeGlassMaterial({ floors = false, contours = false, clipped = false }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    clipping: clipped,
    clippingPlanes: clipped ? DIORAMA_CLIP_PLANES : null,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uFill: { value: 0 },
      uRim: { value: 0 },
      uLine: { value: 1 },
      uFloors: { value: floors ? 1 : 0 },
      uContours: { value: contours ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying vec3 vWorld;
      varying vec3 vNormalWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vNormalWorld = mat3(modelMatrix) * normal;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      uniform vec3 uColor;
      uniform float uFill;
      uniform float uRim;
      uniform float uLine;
      uniform float uFloors;
      uniform float uContours;
      varying vec3 vWorld;
      varying vec3 vNormalWorld;
      // Anti-aliased one-pixel line at every multiple of "spacing", faded out once lines get closer than a few pixels
      float lines(float coord, float spacing) {
        float p = coord / spacing;
        float w = max(fwidth(p), 1e-5);
        float line = 1.0 - min(abs(fract(p - 0.5) - 0.5) / w, 1.0);
        return line * (1.0 - smoothstep(0.18, 0.45, w));
      }
      void main() {
        #include <clipping_planes_fragment>
        vec3 n = normalize(vNormalWorld);
        float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 2.4);
        float alpha = uFill + rim * uRim;
        // Floors and window bays on walls, generated from world position (the models have no UVs)
        float wall = step(abs(n.y), 0.5);
        float across = abs(n.x) > abs(n.z) ? vWorld.z : vWorld.x;
        alpha += uLine * uFloors * wall * (lines(vWorld.y, 1.4) * 0.13 + lines(across, 1.4) * 0.05);
        // Height contours: every metre, stronger every fifth
        alpha += uLine * uContours * (lines(vWorld.y, 1.0) * 0.45 + lines(vWorld.y, 5.0) * 0.45);
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Swaps a loaded sector between its matte materials and a glass-and-edges hologram.
 * Overlays are children of each mesh and join `excluded`, so the depth sensor never sees them.
 */
export function createHologramLayer(excluded) {
  const entries = [];
  const materials = [];
  // Writes depth only: each pixel then shows just the front-most glass surface instead of every layer.
  const prepass = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, clippingPlanes: null });
  const clippedPrepass = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, clippingPlanes: DIORAMA_CLIP_PLANES });
  const cache = new Map();
  materials.push(prepass, clippedPrepass);

  const styleFor = (name) => {
    const prefix = Object.keys(STYLES).find((p) => name.startsWith(p)) ?? 'Struct_';
    if (!cache.has(prefix)) {
      const style = STYLES[prefix];
      const glass = makeGlassMaterial(style);
      const edge = new THREE.LineBasicMaterial({
        transparent: true, depthWrite: false, fog: false, clippingPlanes: style.clipped ? DIORAMA_CLIP_PLANES : null,
      });
      materials.push(glass, edge);
      cache.set(prefix, { ...style, glass, edge });
    }
    return cache.get(prefix);
  };

  const paint = (dark) => {
    const blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    for (const { dark: darkLook, light, fill, glass, edge } of cache.values()) {
      const [color, opacity] = dark ? darkLook : light;
      glass.blending = blending;
      glass.uniforms.uColor.value.setHex(color);
      glass.uniforms.uFill.value = fill ?? (dark ? 0.035 : 0.07);
      glass.uniforms.uRim.value = dark ? 0.17 : 0.14;
      glass.uniforms.uLine.value = dark ? 1 : 1.5;
      edge.blending = blending;
      edge.color.setHex(color);
      edge.opacity = opacity;
    }
  };

  return {
    add(mesh) {
      const style = styleFor(mesh.name);
      const depth = new THREE.Mesh(mesh.geometry, style.clipped ? clippedPrepass : prepass);
      depth.renderOrder = ORDER.prepass;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, style.angle), style.edge);
      edges.renderOrder = ORDER.edges;
      depth.visible = false;
      edges.visible = false;
      mesh.add(depth, edges);
      excluded.push(depth, edges);
      entries.push({ mesh, matte: mesh.material, glass: style.glass, overlays: [depth, edges] });
    },
    set(on, dark) {
      paint(dark);
      for (const { mesh, matte, glass, overlays } of entries) {
        mesh.material = on ? glass : matte;
        mesh.renderOrder = on ? ORDER.glass : 0;
        mesh.castShadow = mesh.userData.castsShadow && !on;
        for (const o of overlays) o.visible = on;
      }
    },
    dispose() {
      materials.forEach((m) => m.dispose());
    },
  };
}
