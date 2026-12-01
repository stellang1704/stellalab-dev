/**
 * Per-point spring simulation for a point cloud reacting to the pointer. Points near the pointer
 * ray (at any depth) drift away, twist and are carried along by its motion, then spring back, each
 * with its own lag. It also keeps a per-point mark of where the pointer has been, which fades.
 * No Three.js dependency; vectors are plain {x, y, z} objects.
 */
export const CURSOR_FIELD = {
  radius: 1.4, // reach around the pointer, in world units at the focus distance
  reachJitter: 0.45, // per-point spread of that reach (0 to 1), which feathers the edge unevenly
  push: 0.3, // radial drift of the points away from the pointer
  swirl: 0.15, // twist around the ray
  drag: 0.04, // seconds of pointer motion that nearby points are carried along
  maxSpeed: 9, // pointer speed cap for the drag, in world units per second
  stiffness: 19, // return spring; higher snaps back faster
  damping: 4.8, // lower leaves a longer wobble
  glowFade: 2.2, // per second; how fast a point forgets that the pointer passed
};

const MAX_STEP = 1 / 120;

export function createCursorField(count, random = Math.random) {
  return {
    offset: new Float32Array(count * 3),
    velocity: new Float32Array(count * 3),
    // Spreads the spring stiffness so neighbours trail each other instead of moving as one lump.
    softness: Float32Array.from({ length: count }, () => 0.55 + random() * 0.9),
    // 0 to 1: how strongly the pointer is on each point, fading after it moves on.
    glow: new Float32Array(count),
    // −1 to 1: how much further or closer than average each point notices the pointer.
    spread: Float32Array.from({ length: count }, () => random() * 2 - 1),
  };
}

/**
 * Advances the field by dt seconds.
 * @param points local point positions (xyz triples)
 * @param matrix column-major 4×4 world matrix of the cloud
 * @param ray    { origin, direction } of the pointer, direction normalised
 * @param focus  distance along the ray at which `radius` and `motion` are measured. The reach is a
 *               cone, so it covers the same circle on screen at every depth.
 * @param motion pointer velocity at the focus distance, in world units per second
 * @param hover  0 (pointer away) to 1
 */
export function stepCursorField(field, dt, { points, matrix: m, ray, focus, motion, hover }, cfg = CURSOR_FIELD) {
  if (!(dt > 0)) return;
  const { offset, velocity, softness, spread, glow } = field;
  const fade = Math.exp(-cfg.glowFade * dt);
  const { origin: o, direction: d } = ray;
  const steps = Math.ceil(dt / MAX_STEP - 1e-6);
  const h = dt / steps;
  const decay = Math.exp(-cfg.damping * h);
  const speed = Math.hypot(motion.x, motion.y, motion.z);
  const carry = cfg.drag * (speed > cfg.maxSpeed ? cfg.maxSpeed / speed : 1);

  for (let i = 0; i < softness.length; i++) {
    const j = i * 3;
    const x = points[j];
    const y = points[j + 1];
    const z = points[j + 2];
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12] - o.x;
    const wy = m[1] * x + m[5] * y + m[9] * z + m[13] - o.y;
    const wz = m[2] * x + m[6] * y + m[10] * z + m[14] - o.z;
    const along = wx * d.x + wy * d.y + wz * d.z;
    const px = wx - d.x * along;
    const py = wy - d.y * along;
    const pz = wz - d.z * along;
    // Gaussian falloff: no edge to the area of effect, and no jump at its centre.
    const scale = along / focus;
    const reach = cfg.radius * scale * (1 + cfg.reachJitter * spread[i]);
    const weight = along > 0 ? hover * Math.exp(-(px * px + py * py + pz * pz) / (reach * reach)) : 0;
    const push = cfg.push * weight;
    const swirl = cfg.swirl * weight;
    const drag = carry * scale * weight;
    glow[i] = Math.max(weight, glow[i] * fade);
    const target = [
      px * push + (d.y * pz - d.z * py) * swirl + motion.x * drag,
      py * push + (d.z * px - d.x * pz) * swirl + motion.y * drag,
      pz * push + (d.x * py - d.y * px) * swirl + motion.z * drag,
    ];
    const pull = cfg.stiffness * softness[i] * h;
    for (let c = 0; c < 3; c++) {
      const k = j + c;
      let v = velocity[k];
      let p = offset[k];
      for (let s = 0; s < steps; s++) {
        v = (v + (target[c] - p) * pull) * decay;
        p += v * h;
      }
      velocity[k] = v;
      offset[k] = p;
    }
  }
}
