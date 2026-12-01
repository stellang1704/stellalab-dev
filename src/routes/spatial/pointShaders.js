import * as THREE from 'three';
import { DIORAMA_CLIP_PLANES } from './constants.js';

export const depthMaterial = () =>
  new THREE.ShaderMaterial({
    clipping: true,
    clippingPlanes: DIORAMA_CLIP_PLANES,
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying float vDepth;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mvPosition.z;
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      #include <clipping_planes_pars_fragment>
      varying float vDepth;
      void main() {
        #include <clipping_planes_fragment>
        gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0);
      }`,
    side: THREE.DoubleSide,
  });

/** Custom hot-core + soft-halo point cloud shader (glows in Dark Diorama mode, crisp dots in Cal/Light). */
export function makePointCloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uSize: { value: 0.085 },
      uScale: { value: 450.0 },
      uOpacity: { value: 0.95 },
      uGlow: { value: 0.0 },
      uInk: { value: 0.0 },
      uTint: { value: new THREE.Color(0xffffff) },
      uThroughTarget: { value: 0.0 },
      uTargetCenter: { value: new THREE.Vector3() },
      uTargetNormal: { value: new THREE.Vector3(0, 0, 1) },
      uVivid: { value: 0.0 },
      uSweepOn: { value: 0.0 },
      uSweep: { value: 0.0 },
      uSensor: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform float uSize;
      uniform float uScale;
      uniform float uThroughTarget;
      uniform vec3 uTargetCenter;
      uniform vec3 uTargetNormal;
      uniform float uSweepOn;
      uniform float uSweep;
      uniform vec3 uSensor;
      varying vec3 vColor;
      varying float vSweep;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(uSize * (uScale / max(-mvPosition.z, 0.2)), 1.5, 54.0);
        // Bright band just behind a front moving away from the sensor, with a short tail
        float behind = uSweep - distance((modelMatrix * vec4(position, 1.0)).xyz, uSensor);
        vSweep = uSweepOn * step(0.0, behind) * exp(-behind * 0.28);
        gl_PointSize *= 1.0 + vSweep * 0.7;
        if (uThroughTarget > 0.5) {
          // A point behind the target is depth-tested as if it sat on it: the target cannot hide it,
          // while anything in front of the target (the drone) still does.
          vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
          float t = dot(uTargetCenter - cameraPosition, uTargetNormal) / dot(world - cameraPosition, uTargetNormal);
          if (t > 0.0 && t < 1.0) {
            vec4 onTarget = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, world, t * 0.999), 1.0);
            gl_Position.z = onTarget.z / onTarget.w * gl_Position.w;
          }
        }
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uGlow;
      uniform float uInk;
      uniform vec3 uTint;
      uniform float uVivid;
      varying vec3 vColor;
      varying float vSweep;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(uv, uv);
        if (r2 > 1.0) discard;
        if (uGlow > 0.5) {
          float core = exp(-r2 * 18.0);
          float halo = exp(-r2 * 3.8);
          vec3 col = mix(vColor * 1.15, vColor * 1.55 + vec3(0.22), core * 0.68);
          float alpha = (halo * 0.42 + core * 0.52) * uOpacity;
          if (uVivid > 0.5) {
            // Hue-preserving version: no white lift, so the ramp stays readable against the glass
            col = vColor * (1.15 + core * 0.35);
            alpha = (halo * 0.3 + core * 0.7) * uOpacity;
          }
          col = mix(col, vec3(0.75, 0.97, 1.0), vSweep * 0.55);
          alpha = min(alpha * (1.0 + vSweep * 1.2), 1.0);
          gl_FragColor = vec4(col, alpha);
        } else if (uInk > 0.5) {
          float disc = 1.0 - smoothstep(0.62, 1.0, r2);
          vec3 inkCol = pow(clamp(vColor, 0.0, 1.0), vec3(1.85)) * 0.78;
          vec3 col = mix(inkCol, inkCol * 0.42, smoothstep(0.42, 0.92, r2));
          // On paper the sweep darkens: a white flash would vanish
          col = mix(col, vec3(0.04, 0.01, 0.16), vSweep * 0.75);
          if (disc < 0.35) discard; // these dots write depth: a faint rim would cut holes in the dots behind
          gl_FragColor = vec4(col, disc * uOpacity);
        } else {
          float disc = 1.0 - smoothstep(0.55, 1.0, r2);
          if (disc < 0.35) discard;
          gl_FragColor = vec4(vColor * uTint, disc * uOpacity);
        }
        #include <colorspace_fragment>
      }
    `,
  });
}
