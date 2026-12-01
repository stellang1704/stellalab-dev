import * as THREE from 'three';
import { DEG2RAD } from '../../math/spatialImagingMath.js';

/** Per-frame update: orbit damping, rotors, traffic animation and keyboard/compass flight. */
export function createFlight({ state, camera, controls, rig, keys, compass, dioramas, scanner, modes, hud }) {
  const { drone } = rig;
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  let animScanTimer = 0;

  return (dt) => {
    controls.update();
    rig.spinRotors(dt);
    if (state.mode !== 'scan') return;
    scanner.animate(dt);
    const activeMixer = dioramas.mixer(state.sector);
    if (activeMixer && !state.animPaused) {
      activeMixer.update(dt);
      animScanTimer += dt;
    }
    const v = 14 * dt;
    const k = keys;
    let moved = false;
    fwd.set(-Math.sin(state.yaw * DEG2RAD), 0, -Math.cos(state.yaw * DEG2RAD));
    right.set(-fwd.z, 0, fwd.x);
    compass.update(camera, fwd.x, fwd.z, k);
    const fwdIn = Math.max(-1, Math.min(1, (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + compass.axis.forward));
    const strIn = Math.max(-1, Math.min(1, (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + compass.axis.strafe));
    const elvIn = Math.max(-1, Math.min(1, (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0) + compass.axis.elev));
    if (fwdIn) { drone.position.addScaledVector(fwd, v * fwdIn); moved = true; }
    if (strIn) { drone.position.addScaledVector(right, v * strIn); moved = true; }
    if (elvIn > 0) { drone.position.y = Math.min(55, drone.position.y + v * elvIn); moved = true; }
    if (elvIn < 0) { drone.position.y = Math.max(1.5, drone.position.y + v * elvIn); moved = true; }
    if (moved) {
      hud.syncControlsUI();
      animScanTimer = 0;
      scanner.scan();
    } else if (!modes.isTransitioning && activeMixer && !state.animPaused && animScanTimer >= 0.08) {
      animScanTimer = 0;
      scanner.scan();
    }
  };
}
