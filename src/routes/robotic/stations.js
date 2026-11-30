import * as THREE from 'three';
import { ARM_POSES_DEG, endEffectorPosition } from '../../math/roboticArmFK.js';
import { D2R } from './constants.js';

/** The three draggable pedestals: positions, meshes once the workcell loads, and the drop ring. */
export function createStations(scene) {
  const stations = {};
  for (const key of ['Reach', 'Pick', 'Inspect']) {
    const def = endEffectorPosition(ARM_POSES_DEG[key].map((d) => d * D2R));
    stations[key] = { id: key, obj: null, defaultPos: def, pos: [...def] };
  }
  const pickables = [];
  const stationRing = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.11, 32),
    new THREE.MeshBasicMaterial({ color: 0x6ee7b7, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  stationRing.rotation.x = -Math.PI / 2;
  stationRing.position.y = 0.006;
  stationRing.visible = false;
  scene.add(stationRing);

  const onWorkcellLoaded = (wc) => {
    pickables.length = 0;
    for (const key of ['Reach', 'Pick', 'Inspect']) {
      const st = wc.getObjectByName(`Station_${key}`);
      if (!st) continue;
      stations[key].obj = st;
      const wcPos = [st.position.x, st.position.y, st.position.z];
      stations[key].defaultPos = [...wcPos];
      stations[key].pos = [...wcPos];
      const payloadBox = new THREE.Box3();
      st.updateWorldMatrix(true, true);
      const stInv = st.matrixWorld.clone().invert();
      st.traverse((child) => {
        if (!child.isMesh) return;
        child.userData.stationId = key;
        pickables.push(child);
        if (!/_Pedestal$/i.test(child.name)) {
          child.geometry.computeBoundingBox();
          const box = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld).applyMatrix4(stInv);
          payloadBox.union(box);
        }
      });
      if (!payloadBox.isEmpty()) {
        const sz = new THREE.Vector3();
        payloadBox.getSize(sz);
        stations[key].payloadHalfExtents = [sz.x * 0.5, sz.y * 0.5, sz.z * 0.5];
      }
    }
  };

  return {
    byId: stations,
    pickables,
    ring: stationRing,
    onWorkcellLoaded,
    list: () => Object.entries(stations).map(([id, st]) => ({ id, pos: st.pos })),
    /** Positions of every station except `excludeId`, keyed by id. */
    othersThan: (excludeId) => Object.fromEntries(Object.entries(stations).filter(([id]) => id !== excludeId).map(([id, s]) => [id, s.pos])),
    reset() {
      for (const st of Object.values(stations)) {
        st.pos = [...st.defaultPos];
        st.obj?.position.set(...st.defaultPos);
      }
    },
  };
}
