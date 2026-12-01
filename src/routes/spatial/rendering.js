import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// Three's bright pass reads one sample per bloom pixel, from an image about three times larger. Thin
// lines are then hit or missed as they move, and the glow around moving traffic blinks. This version
// averages the whole footprint of each bloom pixel, thresholding every sample.
const FILTERED_BRIGHT_PASS = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  uniform vec2 footprint;
  varying vec2 vUv;
  void main() {
    // One sample on every source pixel under this bloom pixel, so the average glow stays as bright
    vec2 count = clamp(ceil(vec2(textureSize(tDiffuse, 0)) * footprint - 0.01), 1.0, 4.0);
    vec3 sum = vec3(0.0);
    for (float x = 0.5; x < count.x; x++) {
      for (float y = 0.5; y < count.y; y++) {
        vec3 texel = texture2D(tDiffuse, vUv + (vec2(x, y) / count - 0.5) * footprint).rgb;
        sum += texel * smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(texel));
      }
    }
    gl_FragColor = vec4(sum / (count.x * count.y), 1.0);
  }`;

/** HDR bloom pipeline used for the glowing point cloud in dark diorama mode. */
export function createBloom(renderer, scene, camera) {
  const composerRT = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: THREE.HalfFloatType,
    samples: 0,
  });
  const composer = new EffectComposer(renderer, composerRT);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.addPass(new RenderPass(scene, camera));
  // Threshold 1.0 keeps lit surfaces (the drone paint) out of the bloom; only HDR overlaps glow.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.18, 0.3, 1.0);
  const footprint = new THREE.Vector2();
  bloomPass.highPassUniforms.footprint = { value: footprint };
  bloomPass.materialHighPassFilter.fragmentShader = FILTERED_BRIGHT_PASS;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  return {
    render: () => composer.render(),
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
      const { width, height } = bloomPass.renderTargetBright;
      footprint.set(1 / width, 1 / height);
    },
    dispose() {
      composer.dispose();
      composerRT.dispose();
    },
  };
}
