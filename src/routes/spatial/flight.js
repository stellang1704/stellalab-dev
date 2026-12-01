import * as THREE from 'three';
import { DEG2RAD } from '../../math/spatialImagingMath.js';

/** Per-frame update: orbit damping, rotors, traffic animation and keyboard/compass flight. */
export function createFlight({ state, camera, controls, rig, keys, compass, dioramas, scanner, modes, hud, marker }) {
  const { drone } = rig;
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const before = new THREE.Vector3();
  const groundNormal = new THREE.Vector3();
  let animScanTimer = 0;

  return (dt) => {
    controls.update();
    rig.spinRotors(dt);
    marker.object.visible = state.mode === 'scan';
    if (state.mode !== 'scan') return;
    scanner.animate(dt);
    const activeMixer = dioramas.mixer(state.sector);
    if (activeMixer && !state.animPaused) {
      activeMixer.update(dt);
      animScanTimer += dt;
    }
    const v = 14 * dt;
    const k = keys;
    fwd.set(-Math.sin(state.yaw * DEG2RAD), 0, -Math.cos(state.yaw * DEG2RAD));
    right.set(-fwd.z, 0, fwd.x);
    compass.update(camera, fwd.x, fwd.z, k, drone.position.y);
    const fwdIn = Math.max(-1, Math.min(1, (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + compass.axis.forward));
    const strIn = Math.max(-1, Math.min(1, (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + compass.axis.strafe));
    const elvIn = Math.max(-1, Math.min(1, (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0) + compass.axis.elev));
    before.copy(drone.position);
    if (fwdIn || strIn || elvIn) {
      delta.set(0, v * elvIn, 0).addScaledVector(fwd, v * fwdIn).addScaledVector(right, v * strIn);
      dioramas.moveDrone(state.sector, drone.position, delta);
    }
    const moved = !drone.position.equals(before);
    const ground = dioramas.surfaceBelow(state.sector, drone.position, groundNormal);
    marker.update(drone.position, state.yaw * DEG2RAD, camera, ground, groundNormal);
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
