import * as THREE from 'three';
import { DIORAMA_CLIP_PLANES } from './constants.js';

// The depth pre-pass goes before the point cloud (renderOrder 3), so points behind a surface are depth-rejected;
// the scanner draws those again, faintly, as a ghost layer (see GHOST_OPACITY). Glass and edges come after.
const ORDER = { prepass: 2, glass: 11, edges: 12 };

// Every layer lies on the same surfaces, so each gets its own depth: points and edge lines stay on the
// surface, the glass sits just behind them and the depth pre-pass behind the glass. Without the gaps
// they z-fight, as do the model's faces that overlap in one plane.
const offset = (factor, units) => ({ polygonOffset: true, polygonOffsetFactor: factor, polygonOffsetUnits: units });
const GLASS_DEPTH = offset(2, 2);
const PREPASS_DEPTH = offset(3, 6);

/**
 * Look per mesh-name prefix, as [colour, edge opacity] per theme, plus the crease angle that makes an edge.
 * Dark adds light on black. Light draws slate ink on paper: landmarks in a deeper indigo, everything else
 * pale, and faces washed by their direction so volume does not depend on heavy outlines. Every edge is one
 * pixel wide (WebGL), so weight comes from tone and from how many edges crowd together.
 */
const STYLES = {
  Plinth_: { dark: [0x2b5b84, 0.55], light: [0x94a0b3, 0.38], angle: 22 },
  Terrain_: { dark: [0x2b8fb0, 0.12], light: [0x8b97a8, 0.1], angle: 18, contours: true },
  Water_: { dark: [0x1bd7ff, 0.45], light: [0x3f7d99, 0.52], angle: 22 },
  // Vehicles are small and detailed: on paper they drop facet edges and merge crowded ones, or the lines clot.
  Anim_: { dark: [0xffb84d, 0.95], light: [0xc2660a, 0.6], angle: 22, lightEdges: { angle: 35, gap: 0.3 }, fill: 0.22, clipped: true },
  // Landmarks stand out by deeper ink on light: a violet would read as scanned points.
  Landmark_: { dark: [0x826df6, 0.6], light: [0x37406b, 0.55], angle: 22, floors: true },
  Util_: { dark: [0x826df6, 0.6], light: [0x59648a, 0.45], angle: 22 },
  Struct_: { dark: [0x38d6ff, 0.4], light: [0x68758f, 0.5], angle: 22, floors: true },
};

/**
 * Keeps one line where several run side by side closer than `gap`, such as the two edges of a bevel.
 * Longer segments win; a shorter one goes when both its ends lie next to a kept, nearly parallel segment.
 */
export function thinEdges(geometry, gap) {
  const { array } = geometry.attributes.position;
  const segments = [];
  for (let i = 0; i < array.length; i += 6) {
    const line = new THREE.Line3(new THREE.Vector3().fromArray(array, i), new THREE.Vector3().fromArray(array, i + 3));
    segments.push({ line, length: line.distance(), direction: line.delta(new THREE.Vector3()).normalize() });
  }
  segments.sort((a, b) => b.length - a.length);
  const closest = new THREE.Vector3();
  const beside = (point, line) => line.closestPointToPoint(point, true, closest).distanceTo(point) < gap;
  const kept = [];
  for (const segment of segments) {
    const covered = kept.some(({ line, direction }) => Math.abs(direction.dot(segment.direction)) > 0.9
      && beside(segment.line.start, line) && beside(segment.line.end, line));
    if (!covered) kept.push(segment);
  }
  return new THREE.BufferGeometry().setFromPoints(kept.flatMap(({ line }) => [line.start, line.end]));
}

function makeGlassMaterial({ floors = false, contours = false, clipped = false }) {
  return new THREE.ShaderMaterial({
    ...GLASS_DEPTH,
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
      uShade: { value: 0 },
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
      uniform float uShade;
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
        float rim = pow(max(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 0.0), 2.4);
        float alpha = uFill + rim * uRim;
        // Floors and window bays on walls, generated from world position (the models have no UVs)
        float wall = step(abs(n.y), 0.5);
        // The bias keeps walls at exactly 45 degrees (octagonal towers) from flipping axis per pixel
        float across = abs(n.x) > abs(n.z) + 0.01 ? vWorld.z : vWorld.x;
        alpha += uLine * uFloors * wall * (lines(vWorld.y, 1.4) * 0.13 + lines(across, 1.4) * 0.05);
        // Height contours: every metre, stronger every fifth
        // Level ground gets none: lying exactly on a contour height, it would fill with flickering noise.
        float sloped = 1.0 - step(0.9995, abs(n.y));
        alpha += uLine * uContours * sloped * (lines(vWorld.y, 1.0) * 0.45 + lines(vWorld.y, 5.0) * 0.45);
        // Faces turned away from a fixed light get a wash (flat ground excluded)
        alpha += uShade * (1.0 - max(dot(n, normalize(vec3(-0.45, 0.8, 0.4))), 0.0)) * (1.0 - uContours);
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
  const prepassStyle = { ...PREPASS_DEPTH, colorWrite: false, transparent: true };
  const prepass = new THREE.MeshBasicMaterial({ ...prepassStyle, clippingPlanes: null });
  const clippedPrepass = new THREE.MeshBasicMaterial({ ...prepassStyle, clippingPlanes: DIORAMA_CLIP_PLANES });
  const cache = new Map();
  const edgeGeometries = [];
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
      glass.uniforms.uLine.value = dark ? 1 : 1.1;
      glass.uniforms.uShade.value = dark ? 0 : 0.18;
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
      const darkEdges = new THREE.EdgesGeometry(mesh.geometry, style.angle);
      let lightEdges = darkEdges;
      if (style.lightEdges) {
        const sharp = new THREE.EdgesGeometry(mesh.geometry, style.lightEdges.angle);
        lightEdges = thinEdges(sharp, style.lightEdges.gap);
        sharp.dispose();
      }
      edgeGeometries.push(darkEdges, lightEdges);
      const edges = new THREE.LineSegments(darkEdges, style.edge);
      edges.renderOrder = ORDER.edges;
      depth.visible = false;
      edges.visible = false;
      mesh.add(depth, edges);
      excluded.push(depth, edges);
      entries.push({ mesh, matte: mesh.material, glass: style.glass, overlays: [depth, edges], edges, darkEdges, lightEdges });
    },
    set(on, dark) {
      paint(dark);
      for (const { mesh, matte, glass, overlays, edges, darkEdges, lightEdges } of entries) {
        edges.geometry = dark ? darkEdges : lightEdges;
        mesh.material = on ? glass : matte;
        mesh.renderOrder = on ? ORDER.glass : 0;
        mesh.castShadow = mesh.userData.castsShadow && !on;
        for (const o of overlays) o.visible = on;
      }
    },
    dispose() {
      materials.forEach((m) => m.dispose());
      edgeGeometries.forEach((g) => g.dispose()); // the set not on screen is not reachable through the scene
    },
  };
}
