import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * GLTF loader with Draco support, using the decoder bundled with three.js.
 * Dispose `draco` on route unmount, not earlier, so that retries can still decode.
 */
export function createGltfLoader(loadingManager) {
  const draco = new DRACOLoader();
  return { loader: new GLTFLoader(loadingManager).setDRACOLoader(draco), draco };
}
