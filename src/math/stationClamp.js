/**
 * Project 03 — where a station's clamping fork screws into the optical breadboard.
 * Port of `clamp_hole` in the Blender workcell build, so both place the fork on the same hole.
 */
import { STATION_CONSTRAINTS } from './roboticArmFK.js';

/** Screw positions the fork slot allows, measured from the station axis (m). */
export const CLAMP_SLOT = Object.freeze({ min: 0.108, max: 0.178 });
/** Outermost tapped hole along X and Z (m). */
export const HOLE_EXTENT = 1.8;

const EPS = 1e-9;

/**
 * For a station at web (x, z): the tapped hole in slot range whose direction is closest to straight
 * outwards from the arm axis (ties go to the nearer hole), so the fork never points at the arm's base.
 * Returns { angle, distance, hole: [x, z] }, or null when no hole is in range. `angle` is the fork's
 * rotation about +Y in radians, from +X.
 */
export function clampPlacement(x, z) {
  const pitch = STATION_CONSTRAINTS.gridPitch;
  // The rule is evaluated in the Blender ground plane (x, y = −z).
  const y = -z;
  const outward = Math.atan2(y, x);
  const reach = Math.ceil(CLAMP_SLOT.max / pitch) + 1;
  const ci = Math.round(x / pitch);
  const cj = Math.round(y / pitch);
  let best = null;
  for (let i = ci - reach; i <= ci + reach; i++) {
    for (let j = cj - reach; j <= cj + reach; j++) {
      const hx = i * pitch;
      const hy = j * pitch;
      const distance = Math.hypot(hx - x, hy - y);
      if (distance < CLAMP_SLOT.min || distance > CLAMP_SLOT.max) continue;
      if (Math.max(Math.abs(hx), Math.abs(hy)) > HOLE_EXTENT + EPS) continue;
      const angle = Math.atan2(hy - y, hx - x);
      const turn = Math.abs(Math.atan2(Math.sin(angle - outward), Math.cos(angle - outward)));
      // The epsilon keeps mirrored holes from swapping on rounding noise: the first one found stays.
      const better = !best || turn < best.turn - EPS || (turn < best.turn + EPS && distance < best.distance - EPS);
      if (better) best = { turn, angle, distance, hole: [hx, -hy] };
    }
  }
  return best && { angle: best.angle, distance: best.distance, hole: best.hole };
}
