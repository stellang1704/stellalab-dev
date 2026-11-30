import { disposeObject } from '../../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../../core/assets.js';

const DEFAULT_PENTHOUSE_GLB = '/models/lightspace/penthouse.glb';
const DEFAULT_CITY_GLB = '/models/lightspace/city_env.glb';

// A global override (empty string disables loading) wins over the shipped file.
function modelUrl(globalName, fallbackUrl) {
  if (typeof window !== 'undefined' && window[globalName] !== undefined) return window[globalName];
  return import.meta.env?.DEV ? `${fallbackUrl}?t=${Date.now()}` : fallbackUrl;
}

/**
 * Loads penthouse.glb and city_env.glb in parallel, swapping out the procedural fallbacks.
 * `onPenthouseChanged` runs whenever the meshes on screen change, including after a retry.
 */
export function loadModels({ loader, scene, root, fallback, city, surfaces, isAlive, onPenthouseChanged }) {
  const showFallbackPenthouse = () => {
    fallback.group.visible = true;
    surfaces.register(fallback.meshes);
  };
  const loadPenthouse = (url) =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) { disposeObject(gltf.scene); return; }
        scene.remove(fallback.group);
        disposeObject(fallback.group);
        const glbMeshes = [];
        gltf.scene.traverse((c) => { if (c.isMesh) glbMeshes.push(c); });
        surfaces.register(glbMeshes, { fromGlb: true });
        scene.add(gltf.scene);
        onPenthouseChanged();
      })
      .catch(() => {
        if (!isAlive()) return;
        showFallbackPenthouse();
        onPenthouseChanged();
        showAssetRetryBanner(root, 'penthouse.glb', () => loadPenthouse(url));
      });
  const loadCity = (url) =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) { disposeObject(gltf.scene); return; }
        scene.remove(city);
        disposeObject(city);
        gltf.scene.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        scene.add(gltf.scene);
      })
      .catch(() => {
        if (!isAlive()) return;
        city.visible = true;
        showAssetRetryBanner(root, 'city_env.glb', () => loadCity(url));
      });

  const pending = [];
  const penthouseUrl = modelUrl('__STELLALAB_LIGHTSPACE_GLB__', DEFAULT_PENTHOUSE_GLB);
  if (penthouseUrl) pending.push(loadPenthouse(penthouseUrl));
  else showFallbackPenthouse();
  const cityUrl = modelUrl('__STELLALAB_LIGHTSPACE_CITY_GLB__', DEFAULT_CITY_GLB);
  if (cityUrl) pending.push(loadCity(cityUrl));
  else city.visible = true;
  return Promise.all(pending);
}
