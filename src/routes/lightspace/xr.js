import * as THREE from 'three';
import { applyHudViewOffset } from '../../core/ui.js';

/** WebXR immersive-vr session: local-floor camera rig plus controller teleportation onto the floor. */
export function createXr({ renderer, camera, cameraRig, controls, root, state, surfaces, isAlive }) {
  const prevXrEnabled = renderer.xr.enabled;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const raycaster = new THREE.Raycaster();
  const vrBtn = root.querySelector('#ls-vr');
  let activeXrSession = null;
  const ctrlRayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]);
  const ctrlRayMat = new THREE.LineBasicMaterial({ color: 0xa899fa, transparent: true, opacity: 0.75 });
  const xrTempMat = new THREE.Matrix4();
  const xrControllers = [0, 1].map((idx) => {
    const ctrl = renderer.xr.getController(idx);
    const rayLine = new THREE.Line(ctrlRayGeo, ctrlRayMat);
    rayLine.visible = false;
    ctrl.add(rayLine);
    const onSelect = () => {
      if (!renderer.xr.isPresenting || !surfaces.walkMeshes.length) return;
      xrTempMat.identity().extractRotation(ctrl.matrixWorld);
      raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
      raycaster.ray.direction.set(0, 0, -1).applyMatrix4(xrTempMat);
      const hit = raycaster.intersectObjects(surfaces.walkMeshes, false)[0];
      if (hit) cameraRig.position.copy(hit.point);
    };
    ctrl.addEventListener('selectend', onSelect);
    cameraRig.add(ctrl);
    return { ctrl, rayLine, onSelect };
  });

  const onXrSessionStart = () => {
    controls.enabled = false;
    camera.clearViewOffset();
    surfaces.ceiling.visible = true;
    cameraRig.position.set(0, 0, 2.5);
    xrControllers.forEach((c) => { c.rayLine.visible = true; });
    if (vrBtn) vrBtn.textContent = 'Exit VR';
  };
  const onXrSessionEnd = () => {
    activeXrSession = null;
    cameraRig.position.set(0, 0, 0);
    xrControllers.forEach((c) => { c.rayLine.visible = false; });
    surfaces.ceiling.visible = state.navMode !== 'dollhouse';
    applyHudViewOffset(camera, root, window.innerWidth, window.innerHeight);
    controls.enabled = true;
    controls.update();
    if (vrBtn) vrBtn.textContent = 'Enter VR';
  };
  renderer.xr.addEventListener('sessionstart', onXrSessionStart);
  renderer.xr.addEventListener('sessionend', onXrSessionEnd);

  if (vrBtn && 'xr' in navigator && navigator.xr?.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
      if (!isAlive() || !vrBtn) return;
      if (supported) {
        vrBtn.disabled = false;
        vrBtn.dataset.tip = 'Launch immersive-vr walkthrough (teleport on Collider_Floor)';
      } else {
        vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
      }
    }).catch(() => {
      if (isAlive() && vrBtn) vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
    });
    vrBtn.addEventListener('click', async () => {
      if (activeXrSession) { await activeXrSession.end(); return; }
      if (!navigator.xr) return;
      try {
        activeXrSession = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        await renderer.xr.setSession(activeXrSession);
      } catch {
        activeXrSession = null;
      }
    });
  } else if (vrBtn) {
    vrBtn.dataset.tip = 'WebXR immersive-vr unavailable on this device/browser';
  }

  return {
    dispose() {
      activeXrSession?.end?.().catch(() => {});
      renderer.xr.removeEventListener('sessionstart', onXrSessionStart);
      renderer.xr.removeEventListener('sessionend', onXrSessionEnd);
      renderer.xr.enabled = prevXrEnabled;
      xrControllers.forEach(({ ctrl, onSelect }) => ctrl.removeEventListener('selectend', onSelect));
      ctrlRayGeo.dispose();
      ctrlRayMat.dispose();
    },
  };
}
