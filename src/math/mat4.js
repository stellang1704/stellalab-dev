/**
 * Minimal 4×4 homogeneous matrix library (pure JS, Float64Array).
 * Storage is COLUMN-MAJOR, identical to THREE.Matrix4.elements, so results can be
 * compared element-by-element with Three.js without transposition.
 *   element (row r, col c) = m[c * 4 + r]
 */

export function identity() {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function fromArray(arr) {
  return Float64Array.from(arr);
}

/** out = a · b */
export function multiply(a, b, out = new Float64Array(16)) {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
      r[c * 4 + row] = s;
    }
  }
  out.set(r);
  return out;
}

export function multiplyChain(...ms) {
  return ms.reduce((acc, m) => multiply(acc, m), identity());
}

export function translation(x, y, z) {
  const m = identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

export function rotationX(t) {
  const c = Math.cos(t), s = Math.sin(t);
  const m = identity();
  m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
  return m;
}

export function rotationY(t) {
  const c = Math.cos(t), s = Math.sin(t);
  const m = identity();
  m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
  return m;
}

export function rotationZ(t) {
  const c = Math.cos(t), s = Math.sin(t);
  const m = identity();
  m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
  return m;
}

export function rotationAxis(axis, t) {
  if (axis === 'x') return rotationX(t);
  if (axis === 'y') return rotationY(t);
  if (axis === 'z') return rotationZ(t);
  throw new Error(`unknown axis ${axis}`);
}

/** Apply to a point (w = 1). Returns [x, y, z]. */
export function transformPoint(m, p) {
  const [x, y, z] = p;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

export function getTranslation(m) {
  return [m[12], m[13], m[14]];
}

export function distance3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
