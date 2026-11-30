/**
 * Shared GLB loading helper with automatic single retry and clean HUD retry banner.
 */

export async function loadGlbWithRetry(loader, url, { retries = 1, delayMs = 350, isAlive = () => true } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await loader.loadAsync(url);
    } catch (err) {
      if (!isAlive() || attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
      if (!isAlive()) throw err;
    }
  }
}

export function showAssetRetryBanner(root, label, onRetry) {
  const controls = root?.querySelector('.controls');
  if (!controls) return;
  // One banner per asset, so two failed files can both be retried.
  controls.querySelector(`.hud-asset-error[data-label="${label}"]`)?.remove();
  const banner = document.createElement('div');
  banner.className = 'hud-asset-error';
  banner.dataset.label = label;
  banner.innerHTML = `<span>Failed to load ${label}</span><button type="button">Retry</button>`;
  banner.querySelector('button').addEventListener('click', () => {
    banner.remove();
    onRetry?.();
  });
  controls.prepend(banner);
}
