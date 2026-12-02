import * as THREE from 'three';
import { gsap } from 'gsap';
import { createHeldKeys } from '../../core/heldKeys.js';
import { createWasdCompass } from '../../core/ui.js';
import { clientToNdc } from '../../core/viewport.js';
import { EYE_HEIGHT, MACRO, NAV_HINTS, WAYPOINTS } from './constants.js';

/** Cutaway orbit, click-to-move and first-person walking, including their HUD controls. */
export function createTour({ scene, camera, controls, renderer, root, state, surfaces }) {
  const applyNavConstraints = (mode) => {
    const isCutaway = mode === 'dollhouse';
    controls.enablePan = false;
    controls.enableZoom = isCutaway;
    controls.minDistance = isCutaway ? 13 : 0.1;
    controls.maxDistance = isCutaway ? 28 : 0.1;
    controls.minPolarAngle = isCutaway ? 0.2 : Math.PI * 0.18;
    controls.maxPolarAngle = isCutaway ? Math.PI * 0.36 : Math.PI * 0.82;
  };
  applyNavConstraints('dollhouse');

  const level1Plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 2.85);
  const { keys, dispose: disposeKeys } = createHeldKeys();
  const compass = createWasdCompass({ vertical: false, bottom: true });
  root.appendChild(compass.el);

  // Subtle floor target reticle ring for Click-to-Move mode
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.24, 32),
    new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  reticle.rotation.x = -Math.PI / 2;
  reticle.visible = false;
  scene.add(reticle);

  const applyFloorCut = () => {
    const activeCut = state.navMode === 'dollhouse' && state.floor === 'l1';
    const clip = activeCut ? [level1Plane] : [];
    surfaces.setClippingPlanes(clip);
    const floorRow = document.getElementById('ls-cutaway-floor');
    if (floorRow) {
      floorRow.hidden = state.navMode !== 'dollhouse';
      floorRow.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.floor === state.floor));
    }
  };
  let isGliding = false;
  const goTo = (name) => {
    state.view = name;
    const isDollhouse = name === 'dollhouse';
    const wp = isDollhouse ? MACRO : WAYPOINTS[name];
    if (!wp) return;
    gsap.killTweensOf([camera.position, controls.target]);
    isGliding = true;
    controls.enabled = false;
    surfaces.ceiling.visible = !isDollhouse; // Dollhouse cutaway hides the roof automatically
    applyFloorCut();
    let target = wp.target;
    if (!isDollhouse) {
      const dir = new THREE.Vector3(...wp.target).sub(new THREE.Vector3(...wp.pos)).normalize().multiplyScalar(0.1);
      target = [wp.pos[0] + dir.x, wp.pos[1] + dir.y, wp.pos[2] + dir.z];
    }
    gsap.to(camera.position, {
      x: wp.pos[0], y: wp.pos[1], z: wp.pos[2],
      duration: 1.75, ease: 'power4.inOut',
      onUpdate: () => camera.lookAt(controls.target),
      onComplete: () => {
        isGliding = false;
        applyNavConstraints(isDollhouse ? 'dollhouse' : state.navMode);
        controls.enabled = true;
        controls.update();
      },
    });
    gsap.to(controls.target, { x: target[0], y: target[1], z: target[2], duration: 1.75, ease: 'power4.inOut' });
    document.querySelectorAll('#ls-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === name));
  };
  const setNavMode = (mode) => {
    state.navMode = mode;
    reticle.visible = false;
    compass.setVisible(mode === 'wasd');
    document.querySelectorAll('#ls-nav-mode button').forEach((b) => b.classList.toggle('on', b.dataset.nav === mode));
    const hintEl = document.getElementById('ls-nav-hint');
    if (hintEl) hintEl.innerHTML = NAV_HINTS[mode] ?? '';
    if (mode === 'dollhouse') {
      goTo('dollhouse');
    } else if (state.view === 'dollhouse') {
      goTo('Living');
    } else {
      surfaces.ceiling.visible = true;
      applyFloorCut();
      applyNavConstraints(mode);
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      controls.target.copy(camera.position).addScaledVector(lookDir, 0.1);
    }
  };

  root.querySelector('#ls-nav-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setNavMode(b.dataset.nav);
  });
  root.querySelector('#ls-cutaway-floor').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.floor = b.dataset.floor;
    applyFloorCut();
  });
  root.querySelector('#ls-view').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (state.navMode === 'dollhouse') setNavMode('click');
    goTo(b.dataset.v);
  });

  // Click-to-Move raycaster & WASD Walk keyboard handlers
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downPt = null;
  const onPointerMove = (e) => {
    if (state.navMode !== 'click' || e.pointerType !== 'mouse') { reticle.visible = false; return; }
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(surfaces.walkMeshes, false)[0];
    if (hit) {
      reticle.position.set(hit.point.x, hit.point.y + 0.015, hit.point.z);
      reticle.visible = true;
    } else {
      reticle.visible = false;
    }
  };
  const onPointerDown = (e) => {
    if (e.target === renderer.domElement) downPt = [e.clientX, e.clientY];
  };
  const onPointerUp = (e) => {
    if (state.navMode !== 'click' || e.target !== renderer.domElement || !downPt) return;
    const dragged = Math.hypot(e.clientX - downPt[0], e.clientY - downPt[1]) > 5;
    downPt = null;
    if (dragged) return;
    const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
    ndc.set(p.x, p.y);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(surfaces.walkMeshes, false)[0];
    if (!hit) return;
    gsap.killTweensOf([camera.position, controls.target]);
    isGliding = true;
    controls.enabled = false;
    const look = controls.target.clone().sub(camera.position).normalize().multiplyScalar(0.1);
    const nextPos = new THREE.Vector3(hit.point.x, hit.point.y + EYE_HEIGHT, hit.point.z);
    const nextTarget = nextPos.clone().add(look);
    gsap.to(camera.position, {
      x: nextPos.x, y: nextPos.y, z: nextPos.z,
      duration: 1.25, ease: 'power3.inOut',
      onUpdate: () => camera.lookAt(controls.target),
      onComplete: () => {
        isGliding = false;
        controls.enabled = true;
        controls.update();
      },
    });
    gsap.to(controls.target, { x: nextTarget.x, y: nextTarget.y, z: nextTarget.z, duration: 1.25, ease: 'power3.inOut' });
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();

  return {
    applyFloorCut,
    update(dt) {
      if (state.navMode === 'wasd') {
        camera.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() > 1e-6) fwd.normalize();
        compass.update(camera, fwd.x, fwd.z, keys);
        const fwdIn = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + compass.axis.forward;
        const strIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + compass.axis.strafe;
        if (fwdIn || strIn) {
          right.crossVectors(fwd, camera.up).normalize();
          move.set(0, 0, 0).addScaledVector(fwd, fwdIn).addScaledVector(right, strIn);
          if (move.lengthSq() > 1) move.normalize();
          move.multiplyScalar(4.0 * dt);
          camera.position.add(move);
          controls.target.add(move);
          camera.position.x = THREE.MathUtils.clamp(camera.position.x, -6.5, 6.5);
          camera.position.z = THREE.MathUtils.clamp(camera.position.z, -4.5, 7.0);
        }
      }
      if (!isGliding) controls.update();
    },
    dispose() {
      disposeKeys();
      gsap.killTweensOf([camera.position, controls.target]);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
    },
  };
}
