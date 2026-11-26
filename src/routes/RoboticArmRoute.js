import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { caseStudy, fmt } from '../core/ui.js';
import { clientToNdc } from '../core/viewport.js';
import {
  ARM_SPEC,
  ARM_POSES_DEG,
  forwardKinematics,
  endEffectorPosition,
  fkError,
  computeJointTelemetry,
  samplePoseTrajectory,
  VALIDATION_CONFIGS_DEG,
} from '../math/roboticArmFK.js';

/**
 * Project 03 — Articulated Industrial Robotic Arm & Optical Metrology Digital Twin.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with selective Shell_* cutaway, X-ray kinematic overlays, and
 * real lever-arm telemetry.
 */
const D2R = Math.PI / 180;
const CLIP_OFF = 0.8;
const TRAJ_MAX_PTS = 64;

let ctx = null;

function createPbrMaterials(clipPlane) {
  return {
    shell: new THREE.MeshStandardMaterial({
      color: 0x1e222a,
      metalness: 0.76,
      roughness: 0.4,
      clippingPlanes: [clipPlane],
      side: THREE.DoubleSide,
    }),
    gear: new THREE.MeshStandardMaterial({ color: 0x3b404c, metalness: 0.88, roughness: 0.28 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd2d9e4, metalness: 0.96, roughness: 0.16 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc87a48, metalness: 0.9, roughness: 0.24 }),
    table: new THREE.MeshStandardMaterial({ color: 0x14171d, metalness: 0.65, roughness: 0.48 }),
  };
}

function tagPart(mesh, name, category, jointIndex, isShell = false) {
  mesh.name = name;
  mesh.userData = { category, jointIndex, isShell };
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildOpticalBreadboard(mats) {
  const group = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 3.8), mats.table);
  plate.position.y = -0.04;
  plate.receiveShadow = true;
  group.add(plate);

  // M6 threaded hole matrix on the breadboard top surface
  const holeGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.004, 10);
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x07080b });
  const coords = [];
  for (let x = -1.65; x <= 1.66; x += 0.15) {
    for (let z = -1.65; z <= 1.66; z += 0.15) {
      if (Math.hypot(x, z) > 0.46) coords.push([x, z]);
    }
  }
  const holes = new THREE.InstancedMesh(holeGeo, holeMat, coords.length);
  const dummy = new THREE.Object3D();
  coords.forEach(([x, z], idx) => {
    dummy.position.set(x, 0.001, z);
    dummy.updateMatrix();
    holes.setMatrixAt(idx, dummy.matrix);
  });
  holes.instanceMatrix.needsUpdate = true;
  group.add(holes);

  // Perimeter millimeter ruler ticks
  const tickPts = [];
  for (let t = -1.8; t <= 1.801; t += 0.1) {
    const len = Math.abs(Math.round(t * 10) % 5) === 0 ? 0.06 : 0.03;
    tickPts.push(t, 0.003, 1.88, t, 0.003, 1.88 - len);
    tickPts.push(t, 0.003, -1.88, t, 0.003, -1.88 + len);
    tickPts.push(1.88, 0.003, t, 1.88 - len, 0.003, t);
    tickPts.push(-1.88, 0.003, t, -1.88 + len, 0.003, t);
  }
  const ticksGeo = new THREE.BufferGeometry();
  ticksGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
  group.add(new THREE.LineSegments(ticksGeo, new THREE.LineBasicMaterial({ color: 0x4b5568, transparent: true, opacity: 0.7 })));

  // Dashed violet workspace reach envelope ring (R = 1.87 m)
  const envPts = [];
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    envPts.push(new THREE.Vector3(Math.cos(a) * 1.87, 0.004, Math.sin(a) * 1.87));
  }
  const envLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(envPts),
    new THREE.LineDashedMaterial({ color: 0x826df6, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.55 }),
  );
  envLine.computeLineDistances();
  group.add(envLine);

  // Calibration cube pedestals at exact Reach, Pick, and Inspect P_FK targets
  const cubeGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  const cubeEdges = new THREE.EdgesGeometry(cubeGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.75 });
  for (const name of ['Reach', 'Pick', 'Inspect']) {
    const [tx, ty, tz] = endEffectorPosition(ARM_POSES_DEG[name].map((d) => d * D2R));
    const postH = Math.max(0.04, ty - 0.045);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, postH, 20), mats.chrome);
    post.position.set(tx, postH / 2, tz);
    post.castShadow = true;
    post.receiveShadow = true;
    const cube = new THREE.Mesh(cubeGeo, mats.chrome);
    cube.position.set(tx, ty, tz);
    cube.castShadow = true;
    cube.add(new THREE.LineSegments(cubeEdges, edgeMat));
    group.add(post, cube);
  }
  return group;
}

function buildProceduralJointAssembly(joint, index, nextLen, mats, pickables) {
  const group = new THREE.Group();
  const r = 0.165 - index * 0.022;
  const isYaw = joint.axis === 'y';

  // Unclipped internal harmonic gear + bearing core + copper stator ring
  const gear = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, isYaw ? 0.09 : 0.15, 24), mats.gear),
    `${joint.name} harmonic gear`,
    'Internal Harmonic Gear',
    index,
    false,
  );
  if (!isYaw) gear.rotation.x = Math.PI / 2;

  const bearing = tagPart(
    new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.11, 12, 28), mats.chrome),
    `${joint.name} bearing race`,
    'Internal Core',
    index,
    false,
  );
  if (isYaw) bearing.rotation.x = Math.PI / 2;

  const coil = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, isYaw ? 0.11 : 0.17, 20), mats.copper),
    `${joint.name} stator coil`,
    'Internal Core',
    index,
    false,
  );
  if (!isYaw) coil.rotation.x = Math.PI / 2;

  // Clipped outer armor housing
  const housing = tagPart(
    new THREE.Mesh(
      isYaw
        ? new THREE.CylinderGeometry(r * 1.45, r * 1.55, 0.18, 32)
        : new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.24, 32),
      mats.shell,
    ),
    `${joint.name} shell`,
    'Outer Shell',
    index,
    true,
  );
  if (!isYaw) housing.rotation.x = Math.PI / 2;

  // Internal coaxial drive shaft + outer armored link shell
  const shaft = tagPart(
    new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.24, nextLen * 0.88, 16), mats.chrome),
    `Link ${index + 1} drive shaft`,
    'Internal Core',
    index,
    false,
  );
  shaft.position.y = nextLen / 2;

  const linkShell = tagPart(
    new THREE.Mesh(new THREE.BoxGeometry(r * 1.35, nextLen * 0.86, r * 1.35), mats.shell),
    `Link ${index + 1} armor shell`,
    'Outer Shell',
    index,
    true,
  );
  linkShell.position.y = nextLen / 2;

  group.add(gear, bearing, coil, housing, shaft, linkShell);
  pickables.push(gear, bearing, coil, housing, shaft, linkShell);
  return { group, gear };
}

function buildKinematicOverlays(scene) {
  const overlay = new THREE.Group();
  overlay.renderOrder = 10;

  const lineMat = (color, opacity = 0.9) =>
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
  const meshMat = (color, opacity = 0.9) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false });

  // Violet skeleton chain: Base(0,0,0) -> P0 -> P1 -> P2 -> P3 -> P_FK (6 vertices)
  const skelPos = new Float32Array(6 * 3);
  const skelGeo = new THREE.BufferGeometry();
  skelGeo.setAttribute('position', new THREE.BufferAttribute(skelPos, 3).setUsage(THREE.DynamicDrawUsage));
  const skelLine = new THREE.Line(skelGeo, lineMat(0x826df6, 0.95));
  skelLine.renderOrder = 10;
  overlay.add(skelLine);

  const nodeGeo = new THREE.SphereGeometry(0.026, 14, 14);
  const jointMarkers = ARM_SPEC.joints.map(() => {
    const m = new THREE.Mesh(nodeGeo, meshMat(0xa899fa, 0.95));
    m.renderOrder = 11;
    overlay.add(m);
    return m;
  });

  // Dynamic angular deflection arcs (θ0..θ3)
  const arcSegments = 24;
  const angleArcs = ARM_SPEC.joints.map(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((arcSegments + 1) * 3), 3));
    const l = new THREE.Line(g, lineMat(0x826df6, 0.65));
    l.renderOrder = 10;
    overlay.add(l);
    return l;
  });

  // Emerald End-Effector Triad + Gimbal Rings driven by T0n
  const triad = new THREE.Group();
  triad.matrixAutoUpdate = false;
  const makeAxis = (dir, color) => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), dir]);
    const l = new THREE.Line(g, lineMat(color, 0.95));
    l.renderOrder = 12;
    return l;
  };
  triad.add(
    makeAxis(new THREE.Vector3(0.22, 0, 0), 0xf87171),
    makeAxis(new THREE.Vector3(0, 0.22, 0), 0x7ee787),
    makeAxis(new THREE.Vector3(0, 0, 0.22), 0x6fd3ff),
  );
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.0035, 8, 36), meshMat(0x7ee787, 0.55));
    ring.rotation.set(...rot);
    ring.renderOrder = 11;
    triad.add(ring);
  }
  const eeCore = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), meshMat(0x7ee787, 1.0));
  eeCore.renderOrder = 12;
  triad.add(eeCore);
  overlay.add(triad);

  // Sweeping 3D trajectory arc trail (violet -> emerald vertex gradient)
  const trajPos = new Float32Array(TRAJ_MAX_PTS * 3);
  const trajCol = new Float32Array(TRAJ_MAX_PTS * 3);
  const cA = new THREE.Color(0x826df6);
  const cB = new THREE.Color(0x7ee787);
  for (let i = 0; i < TRAJ_MAX_PTS; i++) {
    const c = cA.clone().lerp(cB, i / (TRAJ_MAX_PTS - 1));
    trajCol[i * 3] = c.r;
    trajCol[i * 3 + 1] = c.g;
    trajCol[i * 3 + 2] = c.b;
  }
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPos, 3).setUsage(THREE.DynamicDrawUsage));
  trajGeo.setAttribute('color', new THREE.BufferAttribute(trajCol, 3));
  trajGeo.setDrawRange(0, 0);
  const trajLine = new THREE.Line(
    trajGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false }),
  );
  trajLine.frustumCulled = false;
  trajLine.renderOrder = 10;

  scene.add(overlay, trajLine);

  const updateArc = (line, frame, axis, angleRad) => {
    const posAttr = line.geometry.attributes.position;
    const mat = new THREE.Matrix4().fromArray(frame);
    const r = 0.22;
    for (let s = 0; s <= arcSegments; s++) {
      const a = (s / arcSegments) * angleRad;
      const v = axis === 'y'
        ? new THREE.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r)
        : new THREE.Vector3(-Math.sin(a) * r, Math.cos(a) * r, 0);
      v.applyMatrix4(mat);
      posAttr.setXYZ(s, v.x, v.y, v.z);
    }
    posAttr.needsUpdate = true;
    line.visible = Math.abs(angleRad) > 0.02;
  };

  return {
    overlay,
    trajLine,
    updateKinematics(thetasRad) {
      const { T0n, frames } = forwardKinematics(thetasRad);
      skelPos[0] = 0; skelPos[1] = 0; skelPos[2] = 0;
      frames.forEach((f, i) => {
        skelPos[(i + 1) * 3] = f[12];
        skelPos[(i + 1) * 3 + 1] = f[13];
        skelPos[(i + 1) * 3 + 2] = f[14];
        jointMarkers[i].position.set(f[12], f[13], f[14]);
        updateArc(angleArcs[i], f, ARM_SPEC.joints[i].axis, thetasRad[i]);
      });
      skelPos[15] = T0n[12]; skelPos[16] = T0n[13]; skelPos[17] = T0n[14];
      skelGeo.attributes.position.needsUpdate = true;
      triad.matrix.fromArray(T0n);
      triad.matrixWorldNeedsUpdate = true;
    },
    setTrajectory(flatPts) {
      const n = Math.min(TRAJ_MAX_PTS, Math.floor(flatPts.length / 3));
      trajPos.set(flatPts.subarray(0, n * 3));
      trajGeo.setDrawRange(0, n);
      trajGeo.attributes.position.needsUpdate = true;
    },
    pushTrailPoint(p) {
      const count = trajGeo.drawRange.count;
      if (count < TRAJ_MAX_PTS) {
        trajPos.set(p, count * 3);
        trajGeo.setDrawRange(0, count + 1);
      } else {
        trajPos.copyWithin(0, 3);
        trajPos.set(p, (TRAJ_MAX_PTS - 1) * 3);
      }
      trajGeo.attributes.position.needsUpdate = true;
    },
  };
}

function createClipFrame(clipPlane) {
  const geo = new THREE.PlaneGeometry(2.6, 2.8);
  const group = new THREE.Group();
  group.rotation.y = Math.PI / 2;
  group.position.set(clipPlane.constant, 1.35, 0);
  group.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false }),
    ),
    new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.35 }),
    ),
  );
  return group;
}

/**
 * Optional zero-UV Blender .glb attachment hook: maps Part_BaseStatic & Part_J0..J3
 * onto the ARM_SPEC kinematic nodes and classifies Shell, Gear, and Core parts.
 */
function attachOptionalGlb(url, nodes, mats, pickables) {
  if (!url) return;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.load(url, (gltf) => {
    const partNames = ['Part_BaseStatic', 'Part_J0_BaseYaw', 'Part_J1_Shoulder', 'Part_J2_Elbow', 'Part_J3_Wrist'];
    partNames.forEach((pName, idx) => {
      const part = gltf.scene.getObjectByName(pName);
      const target = idx === 0 ? nodes.rootNode : nodes.jointNodes[idx - 1];
      if (!part || !target) return;
      part.traverse((child) => {
        if (!child.isMesh) return;
        const isShell = child.name.startsWith('Shell_');
        child.material = isShell ? mats.shell : child.name.startsWith('Gear_') ? mats.gear : mats.chrome;
        tagPart(child, child.name, isShell ? 'Outer Shell' : 'Internal Core', Math.max(0, idx - 1), isShell);
        pickables.push(child);
      });
      target.add(part);
    });
  }, undefined, () => {});
}

export default {
  id: 'robotic-arm',
  title: 'Robotic Arm',
  mount({ root, sm }) {
    const renderer = sm.renderer;
    root.innerHTML = caseStudy({
      kicker: 'Pillar 03 // Forward Kinematics & Interactive Inspection',
      title: 'Articulated Robotic Arm',
      subtitle: 'Studio-lit 4-DOF digital twin on an optical breadboard &mdash; Float64 FK skeleton, selective shell cutaway, and lever-arm telemetry.',
      controls: `
        ${ARM_SPEC.joints.map((j, i) => `<label>${j.name}<input type="range" data-j="${i}" min="${j.limitsDeg[0]}" max="${j.limitsDeg[1]}" value="0" step="1"/><output id="ra-o${i}">0°</output></label>`).join('')}
        <label>Clipping plane X <input id="ra-clip" type="range" min="-0.8" max="0.8" step="0.01" value="0.00"/><output id="ra-clip-o">0.00 m</output></label>
        <div class="row" id="ra-poses">${Object.keys(ARM_POSES_DEG).map((p) => `<button data-p="${p}">${p}</button>`).join('')}</div>
        <div class="row" id="ra-toggles">
          <button id="ra-vec-toggle" class="on">Kinematic Vectors</button>
          <button id="ra-traj-toggle" class="on">Trajectory Trail</button>
        </div>
        <div class="hud-section-divider">// KINEMATIC &amp; SCENE GRAPH VALIDATION</div>
        <table class="metrics" id="ra-metrics"></table>
        <table class="metrics" id="ra-hud"><tr><td class="muted">Click a shell or internal gear to inspect</td><td></td></tr></table>`,
      stages: {
        Problem: '<p>Articulated mechanisms chain local transforms where any frame error propagates to the end-effector, while opaque housings hide both internal harmonic drives and the mathematical kinematic skeleton.</p>',
        Objective: '<p>Build a studio-lit 4-DOF digital twin with live Float64 FK validation, X-ray kinematic skeleton &amp; trajectory overlays, selective outer-shell cutaway, and through-shell part telemetry.</p>',
        'Technical Approach': `<ul><li><code>T0n = T01 &middot; T12 &middot; &hellip; &middot; T(n&minus;1)n</code>, <code>T = Translate(offset) &middot; Rot(axis, &theta;)</code>, Float64 pure JS.</li>
          <li><code>e = &Vert;P_FK &minus; P_three&Vert;&sub2; &le; 10&supmin;&sup9; m</code> vs. <code>endEffector.matrixWorld</code>; overlays render <code>frames[0..3]</code> &amp; <code>T0n</code> triad.</li>
          <li>Selective <code>Shell_*</code> clipping plane exposes unclipped <code>Gear_*</code> / <code>Core_*</code>; through-shell Raycaster reports lever-arm <code>L_&perp;,i</code> &amp; nominal static moment (end-effector payload only; <code>0 N&middot;m</code> on vertical base yaw).</li></ul>`,
        Implementation: '<p class="muted">Procedural CAD digital twin with RoomEnvironment PMREM studio PBR, optical breadboard pedestals, violet/emerald FK overlays, selective shell cutaway, and zero-UV <code>.glb</code> attachment hooks.</p>',
        Evaluation: '<p>FK error over representative configurations and live joint lever-arm telemetry are shown above and exported to <code>window.__STELLALAB_TELEMETRY__</code>.</p>',
        Limitations: '<ul><li>No inverse kinematics (IK) solver, rigid-body dynamics, or collision physics.</li><li>Selective shell cutaway leaves open walls (no stencil caps) intentionally so internal 3D gears remain exposed.</li></ul>',
      },
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0c10);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xf6f8ff, 2.2);
    key.position.set(3.2, 5.5, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    const rim = new THREE.DirectionalLight(0x826df6, 1.1);
    rim.position.set(-3.5, 3.0, -3.5);
    scene.add(key, rim);

    const gridFloorDark = new THREE.GridHelper(16, 32, 0x222836, 0x12151e);
    gridFloorDark.position.y = -0.082;
    const gridFloorLight = new THREE.GridHelper(16, 32, 0xc9ced8, 0xe4e7ee);
    gridFloorLight.position.y = -0.082;
    scene.add(gridFloorDark, gridFloorLight);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      scene.background.setHex(dark ? 0x0a0c10 : 0xf2f3f6);
      gridFloorDark.visible = dark;
      gridFloorLight.visible = !dark;
      key.intensity = dark ? 2.2 : 2.6;
      rim.color.setHex(dark ? 0x826df6 : 0xffffff);
      rim.intensity = dark ? 1.1 : 1.0;
    };
    syncSceneTheme(getTheme());
    const offTheme = onThemeChange(syncSceneTheme);

    const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.0);
    const mats = createPbrMaterials(clipPlane);
    scene.add(buildOpticalBreadboard(mats));
    const clipFrame = createClipFrame(clipPlane);
    scene.add(clipFrame);

    // Build ARM_SPEC kinematic hierarchy + detailed CAD placeholder parts
    const pickables = [];
    const jointNodes = [];
    const jointGears = [];
    const rootNode = new THREE.Object3D();
    scene.add(rootNode);

    const baseShell = tagPart(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, 0.2, 40), mats.shell), 'Base housing shell', 'Outer Shell', 0, true);
    baseShell.position.y = 0.1;
    const baseBearing = tagPart(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 12, 32), mats.chrome), 'Base slew bearing', 'Internal Core', 0, false);
    baseBearing.rotation.x = Math.PI / 2;
    baseBearing.position.y = 0.18;
    rootNode.add(baseShell, baseBearing);
    pickables.push(baseShell, baseBearing);

    let parent = rootNode;
    ARM_SPEC.joints.forEach((j, i) => {
      const node = new THREE.Object3D();
      node.position.set(...j.offset);
      node.name = j.id;
      parent.add(node);
      jointNodes.push(node);
      const nextLen = i + 1 < ARM_SPEC.joints.length ? ARM_SPEC.joints[i + 1].offset[1] : ARM_SPEC.endEffectorOffset[1];
      const asm = buildProceduralJointAssembly(j, i, nextLen, mats, pickables);
      node.add(asm.group);
      jointGears.push(asm.gear);
      parent = node;
    });

    const endEffector = new THREE.Object3D();
    endEffector.position.set(...ARM_SPEC.endEffectorOffset);
    endEffector.name = 'End-effector';
    parent.add(endEffector);

    const wristActuator = tagPart(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.07, 20), mats.chrome), 'Gripper actuator core', 'End-Effector', 3, false);
    wristActuator.position.y = -0.04;
    const jawGeo = new THREE.BoxGeometry(0.022, 0.095, 0.036);
    const jawL = tagPart(new THREE.Mesh(jawGeo, mats.chrome), 'Gripper jaw L', 'End-Effector', 3, false);
    const jawR = tagPart(new THREE.Mesh(jawGeo, mats.chrome), 'Gripper jaw R', 'End-Effector', 3, false);
    jawL.position.set(-0.045, 0.01, 0);
    jawR.position.set(0.045, 0.01, 0);
    endEffector.add(wristActuator, jawL, jawR);
    pickables.push(wristActuator, jawL, jawR);

    if (typeof window !== 'undefined' && window.__STELLALAB_ROBOTIC_GLB__) {
      attachOptionalGlb(window.__STELLALAB_ROBOTIC_GLB__, { rootNode, jointNodes }, mats, pickables);
    }

    const overlays = buildKinematicOverlays(scene);
    const angles = ARM_SPEC.joints.map(() => 0);
    const setAngles = () => {
      jointNodes.forEach((n, i) => {
        n.rotation.set(0, 0, 0);
        n.rotation[ARM_SPEC.joints[i].axis] = angles[i] * D2R;
        if (jointGears[i]) {
          if (ARM_SPEC.joints[i].axis === 'y') jointGears[i].rotation.y = -angles[i] * 2 * D2R;
          else jointGears[i].rotation.y = angles[i] * 2 * D2R;
        }
      });
      rootNode.updateMatrixWorld(true);
    };
    const measure = (degArr) => {
      const rad = degArr.map((d) => d * D2R);
      const pFK = endEffectorPosition(rad);
      const pThree = new THREE.Vector3().setFromMatrixPosition(endEffector.matrixWorld).toArray();
      return { pFK, pThree, e: fkError(pFK, pThree), rad };
    };

    let validationMax = 0;
    for (const cfg of VALIDATION_CONFIGS_DEG) {
      cfg.forEach((d, i) => (angles[i] = d));
      setAngles();
      validationMax = Math.max(validationMax, measure(cfg).e);
    }
    angles.fill(0);
    setAngles();

    let lastPick = null;
    let selectedCloneMat = null;
    let selectedOrigMat = null;
    const clearHighlight = () => {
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
      document.getElementById('ra-hud').innerHTML = `
        <tr><td>Part</td><td>${obj.name} <span class="muted">(${obj.userData?.category ?? 'Component'})</span></td></tr>
        <tr><td>Joint frame</td><td>${jt.name} &middot; ${(jt.travelRatio * 100).toFixed(0)}% travel</td></tr>
        <tr><td>Origin [X, Y, Z]</td><td>${jt.position.map((v) => v.toFixed(3)).join(', ')} m</td></tr>
        <tr><td>Lever arm / Moment</td><td>${jt.leverArm.toFixed(3)} m &middot; ${jt.axis === 'y' ? '0.0 N&middot;m (vertical axis)' : `${jt.staticTorqueNm.toFixed(1)} N&middot;m (${(jt.loadRatio * 100).toFixed(0)}%)`}</td></tr>`;
    };

    const update = (pushTrail = false) => {
      setAngles();
      const m = measure(angles);
      overlays.updateKinematics(m.rad);
      if (pushTrail) overlays.pushTrailPoint(m.pFK);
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
    sliders.forEach((s) => s.addEventListener('input', () => { angles[+s.dataset.j] = +s.value; update(true); }));

    const gripperState = { open: 0 };
    const syncGripper = () => {
      const offset = 0.042 + gripperState.open * 0.032;
      jawL.position.x = -offset;
      jawR.position.x = offset;
    };

    root.querySelector('#ra-poses').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const target = ARM_POSES_DEG[b.dataset.p];
      overlays.setTrajectory(samplePoseTrajectory(angles, target, 48));
      const proxy = { ...angles };
      ctx.poseTween?.kill();
      ctx.gripTween?.kill();
      ctx.gripTween = gsap.timeline()
        .to(gripperState, { open: 1, duration: 0.25, ease: 'power2.out', onUpdate: syncGripper })
        .to(gripperState, { open: 0, duration: 0.3, ease: 'power2.inOut', onUpdate: syncGripper }, 0.9);
      ctx.poseTween = gsap.to(proxy, {
        ...Object.fromEntries(target.map((v, i) => [i, v])),
        duration: 1.2,
        ease: 'power2.inOut',
        onUpdate: () => {
          target.forEach((_, i) => (angles[i] = proxy[i]));
          syncSliders();
          update(false);
        },
      });
    });

    root.querySelector('#ra-clip').addEventListener('input', (e) => {
      const val = +e.target.value;
      clipPlane.constant = val;
      clipFrame.position.x = val;
      clipFrame.visible = val < CLIP_OFF;
      root.querySelector('#ra-clip-o').textContent = val >= CLIP_OFF ? 'off' : `${val.toFixed(2)} m`;
    });

    root.querySelector('#ra-vec-toggle').addEventListener('click', (e) => {
      const on = e.currentTarget.classList.toggle('on');
      overlays.overlay.visible = on;
    });
    root.querySelector('#ra-traj-toggle').addEventListener('click', (e) => {
      const on = e.currentTarget.classList.toggle('on');
      overlays.trajLine.visible = on;
    });

    // Through-shell Raycaster picking with emissive highlight
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onDown = (e) => {
      if (e.target !== renderer.domElement) return;
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster
        .intersectObjects(pickables, false)
        .find((h) => !h.object.userData?.isShell || clipPlane.distanceToPoint(h.point) >= 0);
      if (!hit) return;
      clearHighlight();
      lastPick = hit.object;
      selectedOrigMat = lastPick.material;
      selectedCloneMat = selectedOrigMat.clone();
      selectedCloneMat.emissive?.setHex(0x3b2d8a);
      lastPick.material = selectedCloneMat;
      showHud(lastPick);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);

    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
    camera.position.set(3.1, 2.35, 3.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.05, 0);
    controls.enableDamping = true;
    gsap.from(camera.position, { x: 5.5, y: 4.5, z: 6.2, duration: 1.5, ease: 'power3.out' });

    // Shift frustum left of the HUD and slightly down below the fixed top navbar
    const applyViewOffset = (w, h) => {
      const offsetY = -Math.round(h * 0.045);
      const hudCollapsed = root.querySelector('.hud-shell')?.classList.contains('is-collapsed');
      if (w > 900 && !hudCollapsed) {
        const hudW = root.querySelector('.panel.case')?.getBoundingClientRect().width || 480;
        camera.setViewOffset(w, h, Math.round(hudW * 0.45), offsetY, w, h);
      } else {
        camera.setViewOffset(w, h, 0, offsetY, w, h);
      }
    };

    update(false);
    ctx = { scene, envRT, controls, onDown, offTheme, renderer, camera, clearHighlight };
    sm.setView({ scene, camera, update: () => controls.update(), resize: applyViewOffset });
  },
  unmount() {
    if (!ctx) return;
    ctx.offTheme?.();
    ctx.poseTween?.kill();
    ctx.gripTween?.kill();
    ctx.clearHighlight();
    gsap.killTweensOf(ctx.camera.position);
    ctx.renderer.domElement.removeEventListener('pointerdown', ctx.onDown);
    ctx.controls.dispose();
    ctx.scene.environment = null;
    ctx.envRT.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
