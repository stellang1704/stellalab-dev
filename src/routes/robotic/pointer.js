import * as THREE from 'three';
import { clientToNdc } from '../../core/viewport.js';
import { planSafePath, snapToBreadboardGrid, STATION_CONSTRAINTS, validateStationPlacement } from '../../math/roboticArmFK.js';
import { labelStations } from './constants.js';

/**
 * Station drag-to-snap plus through-shell part picking on a clean left click.
 * Create it before OrbitControls so that grabbing a pedestal can disable orbiting first;
 * `view.camera` and `view.controls` are filled in afterwards.
 */
export function createPointerControls({ root, renderer, view, angles, arm, stations, motion, inspector }) {
  let snapEnabled = true;
  root.querySelector('#ra-snap-toggle').addEventListener('click', (e) => {
    snapEnabled = e.currentTarget.classList.toggle('on');
  });

  // Station drag-to-snap + Through-shell Raycaster picking on clean left-click release
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  let downPt = null;
  let draggingStation = null;
  let dragLastValid = null;
  let dragStartPos = null;
  let dragPathCache = { key: '', ok: false };

  const onDown = (e) => {
    if (e.button !== 0 || e.target !== renderer.domElement) {
      downPt = null;
      return;
    }
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    const stHit = raycaster.intersectObjects(stations.pickables, false)[0];
    if (stHit?.object?.userData?.stationId) {
      draggingStation = stations.byId[stHit.object.userData.stationId];
      dragLastValid = [...draggingStation.pos];
      dragStartPos = [...draggingStation.pos];
      dragPathCache = { key: '', ok: false };
      view.controls.enabled = false;
      // Keeps move and release events coming when the pointer leaves the canvas.
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = 'grabbing';
      stations.ring.position.set(draggingStation.pos[0], 0.006, draggingStation.pos[2]);
      stations.ring.material.color.setHex(0x6ee7b7);
      stations.ring.visible = true;
      downPt = null;
      return;
    }
    downPt = { x: e.clientX, y: e.clientY };
  };

  const onMove = (e) => {
    if (!draggingStation || !draggingStation.obj) {
      if (e.target === renderer.domElement && stations.pickables.length > 0) {
        const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
        ndc.set(p.x, p.y);
        raycaster.setFromCamera(ndc, view.camera);
        const hovered = raycaster.intersectObjects(stations.pickables, false)[0];
        renderer.domElement.style.cursor = hovered ? 'grab' : '';
      }
      return;
    }
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    if (!raycaster.ray.intersectPlane(tablePlane, hitPt)) return;

    const { minX, maxX, minZ, maxZ } = STATION_CONSTRAINTS.tableBounds;
    const cx = Math.max(minX, Math.min(maxX, hitPt.x));
    const cz = Math.max(minZ, Math.min(maxZ, hitPt.z));
    const [nx, nz] = snapEnabled ? snapToBreadboardGrid(cx, cz) : [cx, cz];
    const candPos = [nx, draggingStation.pos[1], nz];
    draggingStation.obj.position.set(...candPos);
    stations.ring.position.set(nx, 0.006, nz);

    const check = validateStationPlacement(
      draggingStation.id,
      candPos,
      stations.othersThan(draggingStation.id),
      undefined,
      { armDeg: motion.activePose === draggingStation.id ? null : [...angles] },
    );
    // While the arm tracks this station it must also be able to travel there on a verified path,
    // otherwise the drop would be rejected after release.
    if (check.valid && motion.activePose === draggingStation.id) {
      const key = `${nx.toFixed(2)},${nz.toFixed(2)}`;
      if (dragPathCache.key !== key) {
        const list = Object.entries(stations.byId).map(([id, s]) => ({ id, pos: id === draggingStation.id ? candPos : s.pos }));
        dragPathCache = { key, ok: !!planSafePath([...angles], check.ik.anglesDeg, { stations: list, targetStationId: draggingStation.id }) };
      }
      if (!dragPathCache.ok) {
        check.valid = false;
        check.message = 'No collision-free path to this spot: the arm would hit another pedestal.';
      }
    }
    stations.ring.material.color.setHex(check.valid ? 0x6ee7b7 : 0xf87171);
    if (check.valid) {
      dragLastValid = candPos;
      motion.setWarning('');
    } else {
      motion.setWarning(labelStations(check.message));
    }
  };

  const onUp = (e) => {
    if (draggingStation) {
      const st = draggingStation;
      draggingStation = null;
      view.controls.enabled = true;
      renderer.domElement.style.cursor = '';
      stations.ring.visible = false;
      st.pos = [...dragLastValid];
      st.obj?.position.set(...dragLastValid);
      motion.setWarning('');
      if (motion.activePose === st.id) {
      const error = motion.animateToPose(st.id);
        if (error) {
          // Never leave the tracked station in a spot the arm cannot reach: put it back.
          st.pos = [...dragStartPos];
          st.obj?.position.set(...dragStartPos);
          motion.setWarning(`${error.replace(/\.$/, '')} — station moved back.`);
        }
      }
      return;
    }
    const start = downPt;
    downPt = null;
    if (!start || e.button !== 0 || e.target !== renderer.domElement) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    const hit = raycaster.intersectObjects(arm.pickables, false)[0];
    if (hit) inspector.select(hit.object);
    else inspector.clear();
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onUp);
  const onBlur = () => {
    if (draggingStation) onUp();
  };
  window.addEventListener('blur', onBlur);

  return {
    dispose() {
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
