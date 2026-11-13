/**
 * Pure formatters for Loader HUD telemetry and progress indicators.
 */

/**
 * Clamps numeric progress to [0, 100] and formats as a 2-digit tabular string with % suffix.
 * @param {number|string} pct
 * @returns {string} e.g. "00%", "42%", "100%"
 */
export function formatProgress(pct) {
  const numeric = typeof pct === 'number' ? pct : parseFloat(pct) || 0;
  const clamped = Math.min(100, Math.max(0, Math.round(numeric)));
  const padded = clamped < 10 ? `0${clamped}` : `${clamped}`;
  return `${padded}%`;
}

/**
 * Formats HUD status labels into uppercase with standard "// " prefix.
 * @param {string} text
 * @returns {string} e.g. "// INITIALIZING WEBGL2 CONTEXT..."
 */
export function formatStatusText(text) {
  if (!text || typeof text !== 'string' || text.trim() === '') {
    return '// READY';
  }
  const clean = text.trim();
  if (clean.startsWith('//')) {
    return clean.toUpperCase();
  }
  return `// ${clean.toUpperCase()}`;
}

/**
 * Formats asset loading URL and progress into uppercase HUD status text with (loaded/total) count.
 * @param {string} url
 * @param {number} loaded
 * @param {number} total
 * @returns {string} e.g. "// LOADING DRONE.GLB (1/3)"
 */
export function formatAssetStatus(url, loaded = 0, total = 0) {
  const countStr = `(${loaded}/${total})`;

  if (!url || typeof url !== 'string' || url.trim() === '') {
    return `// LOADING ASSETS ${countStr}`;
  }

  const clean = url.trim();
  if (clean.startsWith('data:') || clean.startsWith('blob:')) {
    return `// LOADING INLINE ASSET ${countStr}`;
  }

  try {
    // Strip hash and query string
    const withoutHash = clean.split('#')[0];
    const withoutQuery = withoutHash.split('?')[0];
    const decoded = decodeURIComponent(withoutQuery);
    const segments = decoded.split('/').filter(Boolean);
    const filename = segments.pop() || 'ASSET';
    return `// LOADING ${filename.toUpperCase()} ${countStr}`;
  } catch {
    return `// LOADING ASSET ${countStr}`;
  }
}

