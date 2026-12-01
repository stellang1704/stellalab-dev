/**
 * Project 03 — collision geometry of the rebuilt arm and its stations, measured from the Blender models.
 * Moving links are chains of spheres; whatever they can hit is a box or a cylinder.
 *
 * Link coordinates are web axes in the zero pose with the joint at the origin: x across the pitch plane,
 * y along the link, z along the pitch axes. The "yaw frame" is the same set of axes turned with the base.
 */

/** Gap every sphere keeps from every obstacle and from the table (m). */
export const CLEARANCE = 0.012;

/** A capsule from `a` to `b` as spheres spaced closely enough that their union dips under 1 cm. */
function capsule(a, b, r, finger = false) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (0.75 * r)));
  return Array.from({ length: n + 1 }, (_, i) => ({ p: a.map((v, k) => v + ((b[k] - v) * i) / n), r, finger }));
}

/** Spheres of the three pitching links: upper arm, forearm, wrist with gripper. */
const LINKS = [
  // The upper arm runs 0.21 to one side of the forearm plane, and squares off below the shoulder.
  [
    ...capsule([0, 0, 0.21], [0, 0.73, 0.21], 0.14),
    ...[-0.09, 0.09].flatMap((x) => capsule([x, -0.08, 0.21], [x, 0, 0.21], 0.1)),
  ],
  [
    ...capsule([0, 0.02, -0.01], [0, 0.02, 0.13], 0.125), // elbow housing, bridging both planes
    // its corners, above and below the joint
    ...[-0.055, 0.055].flatMap((x) => [-0.065, 0.065].flatMap((y) => capsule([x, y, -0.06], [x, y, 0.17], 0.09))),
    ...capsule([0, 0.16, 0], [0, 0.22, 0], 0.11),
    ...capsule([0, 0.24, 0], [0, 0.58, 0], 0.085), // forearm tube
    ...capsule([0, 0.66, 0], [0, 0.86, 0], 0.125), // wrist housing
  ],
  [
    ...capsule([0, 0, 0], [0, 0.1, 0], 0.095),
    ...capsule([0, 0.2, -0.04], [0, 0.2, 0.04], 0.09), // palm
    ...capsule([0, 0.27, -0.04], [0, 0.27, 0.03], 0.07),
    ...capsule([0, 0.36, -0.11], [0, 0.36, 0.11], 0.063), // jaw rail
    // Jaws anywhere between closed and fully open.
    ...[-0.075, -0.035, 0.035, 0.075].flatMap((z) => capsule([0, 0.43, z], [0, 0.565, z], 0.04, true)),
  ],
];

/** Static base: [radius, bottom, top] around the yaw axis. */
const BASE = [[0.425, 0, 0.085], [0.345, 0, 0.16], [0.285, 0.12, 0.28]];
/** Rotating column below the shoulder, as a box in the yaw frame (world heights). */
const NECK = { x: [-0.19, 0.23], y: [0.28, 0.5], z: [-0.14, 0.14] };
/** Shoulder housing: a drum along the pitch axis in the yaw frame. */
const SHOULDER_DRUM = { x: 0.3, y: 0.59, r: 0.172, z: [-0.14, 0.245] };
/** Upper arm slab in its own link coordinates; wider around the shoulder joint. */
const UPPER_ARM = [
  { x: [-0.168, 0.168], y: [-0.17, 0.2], z: [0.123, 0.297] },
  { x: [-0.135, 0.135], y: [0.2, 0.86], z: [0.123, 0.297] },
];
/** Nothing of the arm's own body reaches above this height around the base. */
const BODY_TOP = 0.78;

const outside = (v, [lo, hi]) => Math.max(lo - v, v - hi, 0);
const boxHit = (x, y, z, box, reach) =>
  outside(x, box.x) ** 2 + outside(y, box.y) ** 2 + outside(z, box.z) ** 2 < reach * reach;
/** `radial` is the distance from the cylinder's axis, `along` the position on it. */
const cylinderHit = (radial, radius, along, span, reach) =>
  Math.max(radial - radius, 0) ** 2 + outside(along, span) ** 2 < reach * reach;

/** [radius, bottom, top] of a station with its grasp point at height g: clamp and flange, column, head and payload. */
const stationShapes = (g) => [[0.21, 0, 0.065], [0.042, 0, g - 0.1], [0.066, g - 0.11, g + 0.09]];
const STATION_RADIUS = 0.21;
/**
 * The Inspect probe's stylus stands above its grasp point. While the gripper is still farther than
 * STYLUS_RANGE from that point, the open jaws must pass either side of the stylus, never through it.
 * Nearer than that they are closing on the probe, or the held probe has just been nudged.
 */
const STYLUS = { stationId: 'Inspect', radius: 0.012, bottom: 0.045, top: 0.09 };
const STYLUS_RANGE = 0.12;
/**
 * What carries the payload, below the grasp point g: the column and the seating deck. Even the gripping
 * jaws must miss these, so they are tested with the jaws' true half thickness instead of the padded spheres.
 */
const supportShapes = (g) => [[0.042, 0, g - 0.1], [0.066, g - 0.11, g - 0.036]];
const JAW_HALF_THICKNESS = 0.028;
/** Jaw spheres farther than this from the tool axis belong to the open jaws. */
const OPEN_JAW_OFFSET = 0.05;

/**
 * First collision of a pose, as { reason, stationId? }, or null.
 * `joints[i]` is { r, h, pitch }: radial position, height and summed pitch (rad) of shoulder, elbow and wrist
 * in the yaw frame. `relaxed` lists stations whose payload the jaws may close around or leave;
 * `tip` is the gripper position, needed only when `relaxed` is not empty.
 */
export function findCollision(joints, yaw, stations, relaxed, tip) {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const shoulder = joints[0];
  const cosUpper = Math.cos(shoulder.pitch);
  const sinUpper = Math.sin(shoulder.pitch);
  let stationHit = null;
  let selfHit = false;

  for (let i = 0; i < LINKS.length; i++) {
    const { r: originR, h: originH, pitch } = joints[i];
    const cos = Math.cos(pitch);
    const sin = Math.sin(pitch);
    for (const { p, r, finger } of LINKS[i]) {
      const radial = originR + p[0] * cos - p[1] * sin;
      const height = originH + p[0] * sin + p[1] * cos;
      const side = p[2];
      const reach = r + CLEARANCE;
      // The upper arm cannot reach the table or its own base.
      if (i > 0) {
        if (height < reach) return { reason: 'table_collision' };
        if (!selfHit && height - reach < BODY_TOP) {
          const axis = Math.hypot(radial, side);
          selfHit = BASE.some(([br, y0, y1]) => cylinderHit(axis, br, height, [y0, y1], reach)) ||
            boxHit(radial, height, side, NECK, reach) ||
            cylinderHit(Math.hypot(radial - SHOULDER_DRUM.x, height - SHOULDER_DRUM.y), SHOULDER_DRUM.r, side, SHOULDER_DRUM.z, reach);
        }
        // Only the wrist and gripper are wide enough to touch the upper arm beside them.
        if (!selfHit && i === 2) {
          const dr = radial - shoulder.r;
          const dh = height - shoulder.h;
          const lx = dr * cosUpper + dh * sinUpper;
          const ly = dh * cosUpper - dr * sinUpper;
          selfHit = UPPER_ARM.some((box) => boxHit(lx, ly, side, box, reach));
        }
      }
      if (stationHit) continue;
      const x = radial * cosYaw + side * sinYaw;
      const z = side * cosYaw - radial * sinYaw;
      for (const station of stations) {
        const [sx, g, sz] = station.pos;
        const gripping = finger && relaxed.includes(station.id);
        const dx = x - sx;
        const dz = z - sz;
        const near = STATION_RADIUS + reach;
        if (dx > near || -dx > near || dz > near || -dz > near) continue;
        const axis = Math.hypot(dx, dz);
        const hit = gripping
          ? supportShapes(g).some(([sr, y0, y1]) => cylinderHit(axis, sr, height, [y0, y1], JAW_HALF_THICKNESS)) ||
            (station.id === STYLUS.stationId && Math.abs(p[2]) >= OPEN_JAW_OFFSET &&
              cylinderHit(axis, STYLUS.radius, height, [g + STYLUS.bottom, g + STYLUS.top], reach) &&
              Math.hypot(tip[0] - sx, tip[1] - g, tip[2] - sz) > STYLUS_RANGE)
          : stationShapes(g).some(([sr, y0, y1]) => cylinderHit(axis, sr, height, [y0, y1], reach));
        if (hit) {
          stationHit = station.id;
          break;
        }
      }
    }
  }
  if (selfHit) return { reason: 'self_collision' };
  return stationHit === null ? null : { reason: 'station_collision', stationId: stationHit };
}
