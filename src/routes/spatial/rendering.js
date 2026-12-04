import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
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
  // The scene needs anti-aliasing here as much as on the plain canvas: one-pixel hologram lines crawl and
  // flash as the camera turns. It has its own multisampled target because the bloom pass adds light onto
  // the composer's buffers, which a multisampled buffer does not keep once it has been read.
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composerRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, composerRT);
  composer.addPass(new TexturePass(sceneRT.texture));
  // Threshold 1.0 keeps lit surfaces (the drone paint) out of the bloom; only HDR overlaps glow.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.18, 0.3, 1.0);
  const footprint = new THREE.Vector2();
  bloomPass.highPassUniforms.footprint = { value: footprint };
  bloomPass.materialHighPassFilter.fragmentShader = FILTERED_BRIGHT_PASS;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const setSize = (w, h) => {
    const ratio = renderer.getPixelRatio();
    sceneRT.setSize(Math.floor(w * ratio), Math.floor(h * ratio));
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    bloomPass.setSize(w, h); // the glow itself stays at CSS resolution, which sets how wide it spreads
    const { width, height } = bloomPass.renderTargetBright;
    footprint.set(1 / width, 1 / height);
  };
  setSize(innerWidth, innerHeight);

  let drawn = false;
  let warmed = false;

  /**
   * Builds the dark theme's shaders ahead of the first switch to it, which would otherwise freeze while
   * the driver compiles some thirty programs. The scene needs a second variant of every material, because
   * a program differs between drawing to the screen and into a float target; that part compiles in the
   * background. The bloom passes adjust their own shaders when they first draw, so they are built once by
   * drawing a frame into a single pixel.
   */
  const precompile = async () => {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(sceneRT);
    const world = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(previous);
    await world;
    if (drawn || warmed) return;
    warmed = true;
    const scissor = renderer.getScissorTest();
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    composer.render();
    renderer.setScissorTest(scissor);
  };

  return {
    render() {
      drawn = true;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      composer.render();
    },
    precompile,
    setSize,
    dispose() {
      composer.dispose();
      bloomPass.dispose();
      composerRT.dispose();
      sceneRT.dispose();
    },
  };
}
