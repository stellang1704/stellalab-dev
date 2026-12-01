const GRAIN_FUNCTIONS = /* glsl */ `
  varying vec3 vGrainPos;
  varying mat3 vGrainNMat;
  // Two orthonormal rotations so neither the second bead-blast octave nor the brushed streaks align with XYZ.
  const mat3 GRAIN_ROT = mat3(
     0.80,  0.60,  0.00,
    -0.36,  0.48,  0.80,
     0.48, -0.64,  0.60
  );
  const mat3 GRAIN_ROT2 = mat3(
     0.60,  0.00,  0.80,
     0.48,  0.80, -0.36,
    -0.64,  0.60,  0.48
  );
  float grainHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  // C2-continuous quintic value noise in [0, 1] and its exact analytic gradient (zero cell-boundary creases).
  vec4 grainNoiseGrad(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec3 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = grainHash(i + vec3(0, 0, 0));
    float b = grainHash(i + vec3(1, 0, 0));
    float c = grainHash(i + vec3(0, 1, 0));
    float d = grainHash(i + vec3(1, 1, 0));
    float e = grainHash(i + vec3(0, 0, 1));
    float g = grainHash(i + vec3(1, 0, 1));
    float h = grainHash(i + vec3(0, 1, 1));
    float k = grainHash(i + vec3(1, 1, 1));
    float k0 = a;
    float k1 = b - a;
    float k2 = c - a;
    float k3 = e - a;
    float k4 = a - b - c + d;
    float k5 = a - c - e + h;
    float k6 = a - b - e + g;
    float k7 = -a + b + c - d + e - g - h + k;
    float val = k0 + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
    vec3 grad = du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y
    );
    return vec4(val, grad);
  }`;

/**
 * Adds a high-resolution, normal-only micro-grain (2-octave ultra-fine bead-blast + subtle random
 * brushed streaks) to a MeshStandard/Physical material without altering its base roughness.
 * Coordinates are fixed in object space (metres), so no UVs are required and the grain stays put on
 * moving links. Safe to call after other onBeforeCompile patches: it wraps them.
 *
 * @param {THREE.MeshStandardMaterial} material
 * @param {{ bump?: number, fineScale?: number, brush?: number, brushScale?: number }} [options]
 *   `bump` and `brush` are tangent-plane normal perturbation strengths; scales are cycles per metre.
 */
export function addSurfaceGrain(material, { bump = 0.024, fineScale = 1500, brush = 0.018, brushScale = 750 } = {}) {
  const previous = material.onBeforeCompile;
  // Cache keys must name every number baked into the shader, or two settings would share one program.
  const key = `grain4-${bump}-${fineScale}-${brush}-${brushScale}|${material.customProgramCacheKey()}`;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainPos;\nvarying mat3 vGrainNMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrainPos = position;\nvGrainNMat = normalMatrix;');
    const asFloat = (v) => Number(v).toFixed(6);
    const fineScale2 = fineScale * 2.17;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GRAIN_FUNCTIONS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Per-layer anti-aliasing fade: crisp up close, vanishes cleanly before shimmer.
        float grainFw = length(fwidth(vGrainPos));
        float grainFade1 = 1.0 - smoothstep(0.22, 0.70, grainFw * ${asFloat(fineScale)});
        float grainFade2 = 1.0 - smoothstep(0.22, 0.70, grainFw * ${asFloat(fineScale2)});
        float brushFade = 1.0 - smoothstep(0.22, 0.70, grainFw * ${asFloat(brushScale)});
        vec4 grainS1 = grainNoiseGrad(vGrainPos * ${asFloat(fineScale)});
        vec4 grainS2 = grainNoiseGrad((GRAIN_ROT * vGrainPos) * ${asFloat(fineScale2)});
        // Anisotropic stretched noise modulated by a slow mask gives random hairline brushed streaks.
        const vec3 brushStretch = vec3(1.0, 0.08, 1.0);
        vec3 brushCoord = (GRAIN_ROT2 * vGrainPos) * brushStretch * ${asFloat(brushScale)};
        float brushMask = smoothstep(0.42, 0.72, grainNoiseGrad(vGrainPos * 14.0).x);
        vec3 brushGrad = ((grainNoiseGrad(brushCoord).yzw * brushStretch) * GRAIN_ROT2) * (brushMask * brushFade);
        vec3 grainObjGrad = (grainS1.yzw * (0.55 * grainFade1) + (grainS2.yzw * GRAIN_ROT) * (0.45 * grainFade2)) * ${asFloat(bump)}
          + brushGrad * ${asFloat(brush)};
        vec3 grainViewGrad = vGrainNMat * grainObjGrad;
        vec3 grainTanGrad = grainViewGrad - normal * dot(grainViewGrad, normal);
        normal = normalize(normal - grainTanGrad);`);
  };
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
}
