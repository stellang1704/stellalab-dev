import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

/** Faces meeting at more than this angle (deg) get an outline. */
const CREASE_DEG = 28;

/** [colour, face fill, silhouette strength, edge opacity] per theme. */
const LOOK = {
  light: [0x5f7390, 0.1, 0.55, 0.9],
  dark: [0x8ec9ff, 0.035, 0.5, 0.85],
};

/**
 * Shows removed shells as glass with a bright silhouette and drawn creases, so the open arm keeps its
 * outline while the inside stays readable. A depth-only pass first leaves just the front-most surface of
 * the shells, which hides their inner walls and back edges.
 */
export function createGhostCovers() {
  // Pushed back a little so that the creases, which lie on the surface, are not lost in it.
  const depthOnly = new THREE.MeshBasicMaterial({
    colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  });
  const glass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color() }, uFill: { value: 0 }, uRim: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vToEye;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalMatrix * normal;
        vToEye = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFill;
      uniform float uRim;
      varying vec3 vNormalView;
      varying vec3 vToEye;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vToEye))), 2.2);
        gl_FragColor = vec4(uColor, uFill + rim * uRim);
        #include <colorspace_fragment>
      }`,
  });
  const edge = new LineMaterial({ linewidth: 1.6, transparent: true, depthWrite: false });

  return {
    /** Builds the stand-in for one cover mesh, beside it; show it while the cover is hidden. */
    wrap(cover) {
      const group = new THREE.Group();
      group.position.copy(cover.position);
      group.quaternion.copy(cover.quaternion);
      const creases = new THREE.EdgesGeometry(cover.geometry, CREASE_DEG);
      const lines = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(creases), edge);
      creases.dispose();
      const parts = [new THREE.Mesh(cover.geometry, depthOnly), new THREE.Mesh(cover.geometry, glass), lines];
      // After every opaque part, and every depth pass before any glass.
      parts.forEach((part, i) => (part.renderOrder = i + 1));
      group.add(...parts);
      cover.parent.add(group);
      return group;
    },
    setTheme(dark) {
      const [color, fill, rim, opacity] = LOOK[dark ? 'dark' : 'light'];
      glass.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      glass.uniforms.uColor.value.setHex(color);
      glass.uniforms.uFill.value = fill;
      glass.uniforms.uRim.value = rim;
      edge.color.setHex(color);
      edge.opacity = opacity;
    },
  };
}
