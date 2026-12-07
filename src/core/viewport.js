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

/** Pulls a fixed-vertical-FOV perspective camera back on narrow viewports to preserve horizontal framing. */
export function responsiveCameraDistanceScale(aspect, { refAspect = 1.2, maxPull = 2.4 } = {}) {
  const a = Number(aspect);
  if (!Number.isFinite(a) || a <= 0 || a >= refAspect) return 1;
  return Math.min(maxPull, refAspect / a);
}

/** Aspect of the part of the viewport the desktop HUD panel leaves free, so a scene framed for it stays clear of the panel. */
export function hudFreeAspect(w, h, panelWidth = 400) {
  return w > 900 && w > h ? (w - panelWidth) / h : w / h;
}

/** Scales a camera eye position along the ray away from target by `scale`. */
export function scaleCameraFromTarget(pos, target, scale = 1) {
  return [
    target[0] + (pos[0] - target[0]) * scale,
    target[1] + (pos[1] - target[1]) * scale,
    target[2] + (pos[2] - target[2]) * scale,
  ];
}
