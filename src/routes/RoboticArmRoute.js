import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeObject } from '../core/SceneManager.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { caseStudy, fmt } from '../core/ui.js';
import { ARM_SPEC, endEffectorPosition, fkError, VALIDATION_CONFIGS_DEG } from '../math/roboticArmFK.js';

/**
 * Project 03 — Articulated Industrial Robotic Arm (scaffold, 1-week cap).
 * The Three.js hierarchy is built from ARM_SPEC; the pure-JS chain T0n = T01·T12·… is evaluated
 * independently and compared to endEffector.matrixWorld: e = ‖P_FK − P_three‖₂.
 */
const D2R = Math.PI / 180;
const POSES = { Home: [0, 0, 0, 0], Reach: [35, 55, 30, 20], Pick: [-60, 70, 60, 40], Inspect: [90, -25, -70, 60] };

let ctx = null;

export default {
  id: 'robotic-arm',
  title: 'Robotic Arm',
  mount({ root, sm }) {
    const renderer = sm.renderer;
    root.innerHTML = caseStudy({
      kicker: 'Pillar 03 // Forward Kinematics & Interactive Inspection',
      title: 'Articulated Robotic Arm',
      subtitle: 'Forward kinematics through chained homogeneous transforms, verified against the scene graph.',
      controls: `
        ${ARM_SPEC.joints.map((j, i) => `<label>${j.name}<input type="range" data-j="${i}" min="${j.limitsDeg[0]}" max="${j.limitsDeg[1]}" value="0" step="1"/><output id="ra-o${i}">0°</output></label>`).join('')}
        <label>Clipping plane X <input id="ra-clip" type="range" min="-1.2" max="1.2" step="0.01" value="1.2"/><output id="ra-clip-o">off</output></label>
        <div class="row" id="ra-poses">${Object.keys(POSES).map((p) => `<button data-p="${p}">${p}</button>`).join('')}</div>
        <div class="hud-section-divider">// KINEMATIC &amp; SCENE GRAPH VALIDATION</div>
        <table class="metrics" id="ra-metrics"></table>
        <table class="metrics" id="ra-hud"><tr><td class="muted">Click a part to inspect</td><td></td></tr></table>`,
      stages: {
        Problem: '<p>Articulated mechanisms chain local transforms; an error in any frame silently propagates to the end-effector.</p>',
        Objective: '<p>Interactive 4-DOF arm with live FK readout, numerical validation against the renderer, clipping inspection and part picking.</p>',
        'Technical Approach': `<ul><li><code>T0n = T01 · T12 · … · T(n−1)n</code>, <code>T = Translate(offset) · Rot(axis, θ)</code>, Float64 pure JS.</li>
          <li><code>e = ‖P_FK − P_three‖₂</code> vs. <code>endEffector.matrixWorld</code>.</li>
          <li>Standard <code>material.clippingPlanes</code> (no stencil caps); Raycaster picking → HUD.</li></ul>`,
        Implementation: '<p class="muted">Scaffold: primitive links/gearing; detailed mechanical model pending.</p>',
        Evaluation: '<p>FK error over representative configurations is shown above and exported to telemetry.</p>',
        Limitations: '<ul><li>No inverse kinematics, dynamics or collision.</li><li>Clipped sections are open (no caps). Diagnostics are simulated.</li></ul>',
      },
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0e13);
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1d160f, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(3, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    scene.add(key);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    scene.add(new THREE.GridHelper(8, 16, 0x2a2f3a, 0x1a1e27));

    const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1.2);
    const shell = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.5, clippingPlanes: [clipPlane], side: THREE.DoubleSide });
    const gearMat = new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.3, metalness: 0.8, clippingPlanes: [clipPlane] });

    // Build hierarchy from ARM_SPEC
    const pickables = [];
    const jointNodes = [];
    const rootNode = new THREE.Object3D();
    scene.add(rootNode);
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 40), shell(0x3a404c));
    baseMesh.position.y = 0.1;
    baseMesh.name = 'Base housing';
    rootNode.add(baseMesh);
    pickables.push(baseMesh);
    let parent = rootNode;
    ARM_SPEC.joints.forEach((j, i) => {
      const node = new THREE.Object3D();
      node.position.set(...j.offset);
      node.name = j.id;
      parent.add(node);
      jointNodes.push(node);
      const nextLen = i + 1 < ARM_SPEC.joints.length ? ARM_SPEC.joints[i + 1].offset[1] : ARM_SPEC.endEffectorOffset[1];
      const r = 0.16 - i * 0.025;
      const joint = new THREE.Mesh(
        j.axis === 'y' ? new THREE.CylinderGeometry(r * 1.6, r * 1.6, 0.18, 32) : new THREE.CylinderGeometry(r * 1.1, r * 1.1, r * 2.4, 32),
        shell(0xd9d4c7),
      );
      if (j.axis === 'z') joint.rotation.x = Math.PI / 2;
      joint.name = `${j.name} housing`;
      const gear = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, r * 0.18, 10, 24), gearMat);
      if (j.axis === 'y') gear.rotation.x = Math.PI / 2;
      gear.name = `${j.name} gear`;
      const link = new THREE.Mesh(new THREE.BoxGeometry(r * 1.2, nextLen, r * 1.2), shell(i % 2 ? 0x3a404c : 0xe0a040));
      link.position.y = nextLen / 2;
      link.name = `Link ${i + 1}`;
      [joint, link].forEach((m) => { m.castShadow = true; });
      node.add(joint, gear, link);
      pickables.push(joint, gear, link);
      parent = node;
    });
    const endEffector = new THREE.Object3D();
    endEffector.position.set(...ARM_SPEC.endEffectorOffset);
    endEffector.name = 'End-effector';
    parent.add(endEffector);
    const tool = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 20), shell(0x6fd3ff));
    tool.rotation.x = Math.PI;
    tool.name = 'End-effector tool';
    endEffector.add(tool);
    pickables.push(tool);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 16), new THREE.MeshBasicMaterial({ color: 0x7ee787 }));
    scene.add(marker); // placed at P_FK (pure JS) — should coincide with the tool tip frame

    const angles = ARM_SPEC.joints.map(() => 0);
    const setAngles = () => {
      jointNodes.forEach((n, i) => { n.rotation.set(0, 0, 0); n.rotation[ARM_SPEC.joints[i].axis] = angles[i] * D2R; });
      rootNode.updateMatrixWorld(true);
    };
    const measure = (degArr) => {
      const pFK = endEffectorPosition(degArr.map((d) => d * D2R));
      const pThree = new THREE.Vector3().setFromMatrixPosition(endEffector.matrixWorld).toArray();
      return { pFK, pThree, e: fkError(pFK, pThree) };
    };

    // Validation over representative configurations on mount
    let validationMax = 0;
    for (const cfg of VALIDATION_CONFIGS_DEG) {
      cfg.forEach((d, i) => (angles[i] = d));
      setAngles();
      validationMax = Math.max(validationMax, measure(cfg).e);
    }
    angles.fill(0);
    setAngles();

    let lastPick = null;
    const update = () => {
      setAngles();
      const m = measure(angles);
      marker.position.set(...m.pFK);
      document.getElementById('ra-metrics').innerHTML = `
        <tr><td>P_FK (pure JS) [X, Y, Z]</td><td>${m.pFK.map((x) => x.toFixed(4)).join(', ')}</td></tr>
        <tr><td>P_three (matrixWorld)</td><td>${m.pThree.map((x) => x.toFixed(4)).join(', ')}</td></tr>
        <tr><td>e = ‖P_FK − P_three‖₂</td><td class="${m.e <= 1e-5 ? 'pass' : 'fail'}">${fmt(m.e)} m</td></tr>
        <tr><td>max e over ${VALIDATION_CONFIGS_DEG.length} validation configs</td><td class="${validationMax <= 1e-5 ? 'pass' : 'fail'}">${fmt(validationMax)} m</td></tr>`;
      ARM_SPEC.joints.forEach((_, i) => { document.getElementById(`ra-o${i}`).textContent = `${Math.round(angles[i])}°`; });
      if (lastPick) showHud(lastPick);
      setRouteMetrics('robotic-arm', { anglesDeg: [...angles], pFK: m.pFK, pThree: m.pThree, fkError: m.e, fkErrorValidationMax: validationMax });
    };
    const sliders = [...root.querySelectorAll('input[data-j]')];
    const syncSliders = () => sliders.forEach((s, i) => (s.value = angles[i]));
    sliders.forEach((s) => s.addEventListener('input', () => { angles[+s.dataset.j] = +s.value; update(); }));
    root.querySelector('#ra-poses').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const target = POSES[b.dataset.p];
      const proxy = { ...angles };
      ctx.poseTween?.kill();
      ctx.poseTween = gsap.to(proxy, { ...Object.fromEntries(target.map((v, i) => [i, v])), duration: 1.2, ease: 'power2.inOut',
        onUpdate: () => { target.forEach((_, i) => (angles[i] = proxy[i])); syncSliders(); update(); } });
    });
    root.querySelector('#ra-clip').addEventListener('input', (e) => {
      clipPlane.constant = +e.target.value;
      root.querySelector('#ra-clip-o').textContent = +e.target.value >= 1.2 ? 'off' : `${(+e.target.value).toFixed(2)} m`;
    });

    // Raycaster picking → telemetry HUD (diagnostics are simulated)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const showHud = (obj) => {
      const seed = [...obj.name].reduce((a, c) => a + c.charCodeAt(0), 0);
      document.getElementById('ra-hud').innerHTML = `
        <tr><td>Part</td><td>${obj.name}</td></tr>
        <tr><td>Joint angles θ0..θ3</td><td>${angles.map((a) => Math.round(a)).join(' / ')}°</td></tr>
        <tr><td>Temp (simulated)</td><td>${(34 + (seed % 17) + Math.abs(angles[1]) * 0.05).toFixed(1)} °C</td></tr>
        <tr><td>Load (simulated)</td><td>${(20 + (seed % 50)).toFixed(0)} %</td></tr>`;
    };
    const onDown = (e) => {
      if (e.target !== renderer.domElement) return;
      ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      // respect the clipping plane: ignore hits on the clipped side
      const hit = raycaster.intersectObjects(pickables, false).find((h) => clipPlane.distanceToPoint(h.point) >= 0);
      if (hit) { lastPick = hit.object; showHud(hit.object); }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);

    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
    camera.position.set(3.2, 2.6, 3.6);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.1, 0);
    controls.enableDamping = true;
    gsap.from(camera.position, { x: 6, y: 5, z: 7, duration: 1.6, ease: 'power3.out' });

    update();
    ctx = { scene, controls, onDown, renderer, camera };
    sm.setView({ scene, camera, update: () => controls.update() });
  },
  unmount() {
    if (!ctx) return;
    ctx.poseTween?.kill();
    gsap.killTweensOf(ctx.camera.position);
    ctx.renderer.domElement.removeEventListener('pointerdown', ctx.onDown);
    ctx.controls.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
