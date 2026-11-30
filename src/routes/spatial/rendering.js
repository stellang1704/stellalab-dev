import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** HDR bloom pipeline used for the glowing point cloud in dark diorama mode. */
export function createBloom(renderer, scene, camera, hasFloatRT) {
  const composerRT = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0,
  });
  const composer = new EffectComposer(renderer, composerRT);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.34, 0.45, 0.88);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  return {
    render: () => composer.render(),
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
    },
    dispose() {
      composer.dispose();
      composerRT.dispose();
    },
  };
}
