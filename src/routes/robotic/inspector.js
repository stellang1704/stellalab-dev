import { computeJointTelemetry } from '../../math/roboticArmFK.js';
import { D2R, LINK_NAMES } from './constants.js';

/** Click-to-inspect: tints the whole link under the pointer and shows the telemetry of the joint that moves it. */
export function createInspector({ root, angles, arm }) {
  let link = null;
  let tinted = []; // { mesh, material } to restore
  const tints = new Map(); // source material -> highlighted clone

  const clearHighlight = () => {
    for (const { mesh, material } of tinted) mesh.material = material;
    for (const clone of tints.values()) clone.dispose();
    tinted = [];
    tints.clear();
  };

  const highlight = () => {
    for (const mesh of arm.pickables) {
      if (mesh.userData.link !== link) continue;
      const material = mesh.material;
      if (!tints.has(material)) {
        const clone = material.clone();
        clone.emissive.setHex(0x826df6);
        clone.emissiveIntensity = 0.35;
        tints.set(material, clone);
      }
      tinted.push({ mesh, material });
      mesh.material = tints.get(material);
    }
  };

  const showHud = () => {
    const tel = computeJointTelemetry(angles.map((d) => d * D2R));
    // The base does not move; it reports the yaw joint it carries.
    const jt = tel.joints[Math.max(0, link - 1)];
    root.querySelector('#ra-hud').innerHTML = `
      <tr><td>Link</td><td>${LINK_NAMES[link]}</td></tr>
      <tr><td>Joint frame</td><td>${jt.name} &middot; ${(jt.travelRatio * 100).toFixed(0)}% travel</td></tr>
      <tr><td>Origin [X, Y, Z]</td><td>${jt.position.map((v) => v.toFixed(3)).join(', ')} m</td></tr>
      <tr><td>Lever arm / Moment</td><td>${jt.leverArm.toFixed(3)} m &middot; ${jt.axis === 'y' ? '0.0 N&middot;m (yaw)' : `${jt.staticTorqueNm.toFixed(1)} N&middot;m (${(jt.loadRatio * 100).toFixed(0)}%)`}</td></tr>`;
  };

  const deselect = () => {
    clearHighlight();
    link = null;
  };

  return {
    select(mesh) {
      clearHighlight();
      link = mesh.userData.link;
      highlight();
      showHud();
    },
    clear() {
      deselect();
      root.querySelector('#ra-hud').innerHTML = '<tr><td class="muted">Click the arm to inspect a link</td><td></td></tr>';
    },
    deselect,
    /** Rebuilds the highlight from the current materials, after a theme change. */
    retint() {
      if (link === null) return;
      clearHighlight();
      highlight();
    },
    refresh() {
      if (link !== null) showHud();
    },
  };
}
