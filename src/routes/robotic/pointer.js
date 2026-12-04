import * as THREE from 'three';
import { clientToNdc } from '../../core/viewport.js';
import { snapToBreadboardGrid, STATION_CONSTRAINTS } from '../../math/roboticArmFK.js';

/** Three.js raycasts hidden objects too: covers taken off, and fallback parts behind a loaded model. */
function isShown(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

/**
 * Pure pointer & raycast adapter for station dragging and arm link picking.
 * Create it before OrbitControls so grabbing a pedestal disables orbiting first;
 * `view.camera` and `view.controls` are filled in afterwards.
 */
export function createPointerControls({ root, renderer, view, arm, stations, motion, inspector }) {
  let snapEnabled = true;
  root.querySelector('#ra-snap-toggle').addEventListener('click', (e) => {
    snapEnabled = e.currentTarget.classList.toggle('on');
  });

  // Station drag-to-snap + raycast picking on clean left-click release
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  let downPt = null;
  let draggingStation = null;
  let dragPointerId = null;
  let dragLastValid = null;
  let dragStartPos = null;
  // A finger that lands on a station may be starting an orbit: it has to rest there before it drags.
  const HOLD_MS = 250;
  const HOLD_SLOP = 8;
  let pendingGrab = null;

  const cancelGrab = () => {
    clearTimeout(pendingGrab?.timer);
    pendingGrab = null;
  };

  const beginDrag = (stationId, pointerId) => {
    draggingStation = stations.byId[stationId];
    dragPointerId = pointerId;
    dragLastValid = [...draggingStation.pos];
    dragStartPos = [...draggingStation.pos];
    motion.beginStationDrag(draggingStation.id);
    view.controls.enabled = false;
    // Keeps move and release events coming when the pointer leaves the canvas.
    renderer.domElement.setPointerCapture(pointerId);
    renderer.domElement.style.cursor = 'grabbing';
    stations.ring.position.set(draggingStation.pos[0], 0.006, draggingStation.pos[2]);
    stations.ring.material.color.setHex(0x6ee7b7);
    stations.ring.visible = true;
    downPt = null;
  };

  const onDown = (e) => {
    cancelGrab();
    if (draggingStation || e.button !== 0 || e.target !== renderer.domElement) {
      downPt = null;
      return;
    }
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    const stHit = raycaster.intersectObjects(stations.pickables, false)[0];
    if (stHit?.object?.userData?.stationId) {
      const stationId = stHit.object.userData.stationId;
      if (e.pointerType === 'mouse') {
        beginDrag(stationId, e.pointerId);
        return;
      }
      pendingGrab = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        timer: setTimeout(() => {
          const { id } = pendingGrab;
          pendingGrab = null;
          navigator.vibrate?.(12);
          beginDrag(stationId, id);
        }, HOLD_MS),
      };
    }
    downPt = { x: e.clientX, y: e.clientY };
  };

  const onMove = (e) => {
    if (pendingGrab && e.pointerId === pendingGrab.id && Math.hypot(e.clientX - pendingGrab.x, e.clientY - pendingGrab.y) > HOLD_SLOP) cancelGrab();
    if (!draggingStation || !draggingStation.obj) {
      if (e.pointerType === 'mouse' && e.target === renderer.domElement && stations.pickables.length > 0) {
        const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
        ndc.set(p.x, p.y);
        raycaster.setFromCamera(ndc, view.camera);
        const hovered = raycaster.intersectObjects(stations.pickables, false)[0];
        renderer.domElement.style.cursor = hovered ? 'grab' : '';
      }
      return;
    }
    if (e.pointerId !== dragPointerId) return;
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    if (!raycaster.ray.intersectPlane(tablePlane, hitPt)) return;

    const { minX, maxX, minZ, maxZ } = STATION_CONSTRAINTS.tableBounds;
    const cx = Math.max(minX, Math.min(maxX, hitPt.x));
    const cz = Math.max(minZ, Math.min(maxZ, hitPt.z));
    const [nx, nz] = snapEnabled ? snapToBreadboardGrid(cx, cz) : [cx, cz];
    const candPos = [nx, draggingStation.pos[1], nz];
    stations.show(draggingStation, candPos);
    stations.ring.position.set(nx, 0.006, nz);

    const valid = motion.previewStationDrag(draggingStation, candPos);
    stations.ring.material.color.setHex(valid ? 0x6ee7b7 : 0xf87171);
    if (valid) dragLastValid = candPos;
  };

  const onUp = (e) => {
    cancelGrab();
    if (draggingStation) {
      if (e && e.pointerId !== dragPointerId) return;
      const st = draggingStation;
      draggingStation = null;
      dragPointerId = null;
      view.controls.enabled = true;
      renderer.domElement.style.cursor = '';
      stations.ring.visible = false;
      motion.commitStationDrag(st, dragLastValid, dragStartPos);
      return;
    }
    const start = downPt;
    downPt = null;
    if (!start || e.button !== 0 || e.target !== renderer.domElement) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, view.camera);
    const hit = raycaster.intersectObjects(arm.pickables, false).find((h) => isShown(h.object));
    // Taps peel back one layer at a time: first the selection, and only an empty tap with nothing
    // selected falls through to hudShell, which folds the mobile sheet away.
    if (hit) {
      e.keepHudOpen = true;
      if (hit.object.userData.link === inspector.link) inspector.clear();
      else inspector.select(hit.object);
    } else if (inspector.link !== null) {
      e.keepHudOpen = true;
      inspector.clear();
    }
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointermove', onMove);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onUp);
  const onBlur = () => {
    if (draggingStation) onUp();
  };
  window.addEventListener('blur', onBlur);

  // Esc drops the selection; [ and ] step through the links, for those who cannot point at them.
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'Escape' && inspector.link !== null) inspector.clear();
    else if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      inspector.step(e.key === ']' ? 1 : -1);
    }
  };
  window.addEventListener('keydown', onKey);

  return {
    dispose() {
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey);
      cancelGrab();
    },
  };
}
