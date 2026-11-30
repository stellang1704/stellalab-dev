import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { computeJointTelemetry } from '../../math/roboticArmFK.js';
import { D2R } from './constants.js';

/** Click-to-inspect: highlights one arm part and shows its joint telemetry. */
export function createInspector({ root, angles }) {
  let lastPick = null;
  let selectedCloneMat = null;
  let selectedOrigMat = null;
  let selectedOutline = null;
  const clearHighlight = () => {
    if (lastPick && selectedOutline) {
      lastPick.remove(selectedOutline);
      selectedOutline.geometry?.dispose();
      selectedOutline.material?.dispose();
      selectedOutline = null;
    }
    if (lastPick && selectedOrigMat) {
      lastPick.material = selectedOrigMat;
      selectedCloneMat?.dispose();
      selectedCloneMat = null;
      selectedOrigMat = null;
    }
  };

  const showHud = (obj) => {
    const tel = computeJointTelemetry(angles.map((d) => d * D2R));
    const jIdx = obj.userData?.jointIndex ?? 0;
    const jt = tel.joints[jIdx];
    root.querySelector('#ra-hud').innerHTML = `
      <tr><td>Part</td><td>${obj.name} <span class="muted">(${obj.userData?.category ?? 'Component'})</span></td></tr>
      <tr><td>Joint frame</td><td>${jt.name} &middot; ${(jt.travelRatio * 100).toFixed(0)}% travel</td></tr>
      <tr><td>Origin [X, Y, Z]</td><td>${jt.position.map((v) => v.toFixed(3)).join(', ')} m</td></tr>
      <tr><td>Lever arm / Moment</td><td>${jt.leverArm.toFixed(3)} m &middot; ${jt.axis === 'y' ? '0.0 N&middot;m (yaw)' : `${jt.staticTorqueNm.toFixed(1)} N&middot;m (${(jt.loadRatio * 100).toFixed(0)}%)`}</td></tr>`;
  };

  const deselect = () => {
    clearHighlight();
    lastPick = null;
  };

  return {
    select(part) {
      clearHighlight();
    lastPick = part;
    selectedOrigMat = lastPick.material;
    selectedCloneMat = selectedOrigMat.clone();
    selectedCloneMat.emissive?.setHex(0x826df6);
    selectedCloneMat.emissiveIntensity = 0.85;
    lastPick.material = selectedCloneMat;

    const edgesGeo = new THREE.EdgesGeometry(lastPick.geometry, 28);
    const lineGeo = new LineSegmentsGeometry().fromEdgesGeometry(edgesGeo);
    edgesGeo.dispose();
    const lineMat = new LineMaterial({
      color: 0xc4b5fd,
      linewidth: 2.4,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    lineMat.resolution.set(window.innerWidth, window.innerHeight);
    selectedOutline = new LineSegments2(lineGeo, lineMat);
    selectedOutline.renderOrder = 5;
    lastPick.add(selectedOutline);

    showHud(lastPick);
    },
    clear() {
      deselect();
      root.querySelector('#ra-hud').innerHTML = '<tr><td class="muted">Click a shell or internal gear to inspect</td><td></td></tr>';
    },
    deselect,
    refresh() {
      if (lastPick) showHud(lastPick);
    },
    resize(w, h) {
      selectedOutline?.material?.resolution?.set(w, h);
    },
  };
}
