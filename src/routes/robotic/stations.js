import * as THREE from 'three';
import { STATION_DEFAULTS } from '../../math/roboticArmFK.js';
import { clampPlacement } from '../../math/stationClamp.js';

/** The three draggable stations: positions, model nodes once the workcell loads, and the drop ring. */
export function createStations(scene) {
  const stations = {};
  for (const [key, def] of Object.entries(STATION_DEFAULTS)) {
    stations[key] = { id: key, obj: null, defaultPos: [...def], pos: [...def] };
  }
  const pickables = [];
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.215, 0.24, 48),
    new THREE.MeshBasicMaterial({ color: 0x6ee7b7, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  ring.visible = false;
  scene.add(ring);

  /** Shows a station at `pos` and re-seats its clamp on a tapped hole there. */
  const show = (station, pos) => {
    if (!station.obj) return;
    station.obj.position.set(...pos);
    const clamp = clampPlacement(pos[0], pos[2]);
    if (!clamp) return;
    station.fork.rotation.set(0, clamp.angle, 0);
    station.screw.position.x = clamp.distance;
  };

  const onWorkcellLoaded = (workcell) => {
    pickables.length = 0;
    for (const [key, station] of Object.entries(stations)) {
      const obj = workcell.getObjectByName(`Station_${key}`);
      const fork = obj?.getObjectByName(`Core_Station_${key}_Clamp_Pedestal`);
      const screw = obj?.getObjectByName(`Core_Station_${key}_ClampScrew_Pedestal`);
      if (!fork || !screw) continue;
      Object.assign(station, { obj, fork, screw });
      obj.traverse((child) => {
        if (!child.isMesh) return;
        child.userData.stationId = key;
        pickables.push(child);
      });
      show(station, station.pos);
    }
  };

  return {
    byId: stations,
    pickables,
    ring,
    show,
    onWorkcellLoaded,
    list: () => Object.entries(stations).map(([id, st]) => ({ id, pos: st.pos })),
    /** Positions of every station except `excludeId`, keyed by id. */
    othersThan: (excludeId) => Object.fromEntries(Object.entries(stations).filter(([id]) => id !== excludeId).map(([id, s]) => [id, s.pos])),
    reset() {
      for (const station of Object.values(stations)) {
        station.pos = [...station.defaultPos];
        show(station, station.pos);
      }
    },
  };
}
