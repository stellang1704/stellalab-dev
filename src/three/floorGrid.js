import * as THREE from 'three';

/** Radial-faded anti-aliased world floor grid. Lines are fully opaque inside `fadeFrom` and gone at `fadeTo`. */
export function createFloorGrid({ size, minorStep, majorStep, fadeFrom, fadeTo, minorColor, majorColor, opacity }) {
  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColorMinor: { value: new THREE.Color(minorColor) },
      uColorMajor: { value: new THREE.Color(majorColor) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vXZ;
      uniform vec3 uColorMinor;
      uniform vec3 uColorMajor;
      uniform float uOpacity;
      float gridFactor(vec2 coord, float stepSize) {
        vec2 p = coord / stepSize;
        vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float minor = gridFactor(vXZ, ${minorStep.toFixed(2)});
        float major = gridFactor(vXZ, ${majorStep.toFixed(2)});
        float radial = smoothstep(${fadeTo.toFixed(2)}, ${fadeFrom.toFixed(2)}, length(vXZ));
        float line = max(minor * 0.55, major);
        float alpha = line * radial * uOpacity;
        if (alpha < 0.004) discard;
        vec3 col = mix(uColorMinor, uColorMajor, major);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}
