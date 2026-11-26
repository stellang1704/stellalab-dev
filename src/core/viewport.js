/**
 * Shared viewport helpers for DPR clamping and rect-relative NDC pointer conversion.
 */

export function cappedDpr(
  dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1,
  max = 2,
) {
  const num = Number(dpr);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.min(Math.max(num, 1), max);
}

export function clientToNdc(clientX, clientY, rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -((clientY - rect.top) / rect.height) * 2 + 1,
  };
}
