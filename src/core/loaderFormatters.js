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
