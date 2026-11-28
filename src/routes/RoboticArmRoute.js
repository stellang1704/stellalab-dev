import * as THREE from 'three';
import { gsap } from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { disposeObject } from '../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../core/assets.js';
import { setRouteMetrics } from '../core/telemetry.js';
import { getTheme, onThemeChange } from '../core/theme.js';
import { applyHudViewOffset, caseStudy, fmt } from '../core/ui.js';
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
  STATION_CONSTRAINTS,
  solveArmIK,
  snapToBreadboardGrid,
  validateStationPlacement,
} from '../math/roboticArmFK.js';

/**
 * Project 03 — Articulated Industrial Robotic Arm & Optical Metrology Digital Twin.
 * Pure-JS Float64 forward kinematics (T0n = T01·T12·T23·T34·Tee) verified against Three.js
 * endEffector.matrixWorld, with selective Shell_* cutaway, X-ray kinematic overlays, and
 * real lever-arm telemetry.
 */
const D2R = Math.PI / 180;
const CLIP_OFF = 2.4;
const TRAJ_MAX_PTS = 64;
const POSE_LABELS = { Home: 'Home', Reach: 'Optics', Pick: 'Gauge', Inspect: 'Sensor' };
const POSE_TIPS = {
  Home: 'Animate to Home pose',
  Reach: 'Move to Optics lens mount station',
  Pick: 'Move to Gauge calibration block station',
  Inspect: 'Move to Sensor metrology probe station',
};

let ctx = null;

const GLB_GEAR_DRIVES = {
  Gear_J0_Drive: { axis: 'y', ratio: -2.0 },
  Gear_J0_Pinion: { axis: 'x', ratio: 3.33 },
  Gear_J1_Harmonic: { axis: 'z', ratio: 2.0 },
  Gear_J1_Idler: { axis: 'z', ratio: -2.91 },
  Gear_J2_Harmonic: { axis: 'z', ratio: 2.0 },
  Gear_J2_WristDrive: { axis: 'y', ratio: -2.55 },
  Gear_J3_WristGear: { axis: 'z', ratio: 2.0 },
};

function createBrushedMetalMaps(size = 256) {
  const height = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);
  const normData = new Uint8Array(size * size * 4);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const addTileableNoise = (gridSize, amp) => {
    const g = new Float32Array(gridSize * gridSize);
    for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
    const step = size / gridSize;
    for (let y = 0; y < size; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy) % gridSize;
      const y1 = (y0 + 1) % gridSize;
      const ty = gy - Math.floor(gy);
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx) % gridSize;
        const x1 = (x0 + 1) % gridSize;
        const tx = gx - Math.floor(gx);
        const sx = tx * tx * (3 - 2 * tx);
        const v0 = g[y0 * gridSize + x0] * (1 - sx) + g[y0 * gridSize + x1] * sx;
        const v1 = g[y1 * gridSize + x0] * (1 - sx) + g[y1 * gridSize + x1] * sx;
        height[y * size + x] += (v0 * (1 - sy) + v1 * sy) * amp;
      }
    }
  };
  // Soft multi-scale bead-blast noise + fine grain
  addTileableNoise(32, 0.22);
  addTileableNoise(64, 0.16);
  for (let i = 0; i < height.length; i++) height[i] += (rand() - 0.5) * 0.14;

  // Light randomized micro-scratches (no uniform rings)
  for (let s = 0; s < 220; s++) {
    let x = rand() * size;
    let y = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = 10 + rand() * 26;
    const depth = (rand() > 0.5 ? 1 : -1) * (0.04 + rand() * 0.08);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    for (let t = 0; t < len; t++) {
      const px = ((Math.round(x + dx * t) % size) + size) % size;
      const py = ((Math.round(y + dy * t) % size) + size) % size;
      height[py * size + px] += depth * Math.sin((t / len) * Math.PI);
    }
  }

  for (let i = 0; i < height.length; i++) {
    const rv = Math.max(198, Math.min(248, Math.round(224 + height[i] * 32)));
    const o = i * 4;
    roughData[o] = rv;
    roughData[o + 1] = rv;
    roughData[o + 2] = rv;
    roughData[o + 3] = 255;
  }

  const strength = 0.65;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const len = Math.hypot(-dx, -dy, 1);
      const o = (y * size + x) * 4;
      normData[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normData[o + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      normData[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normData[o + 3] = 255;
    }
  }
  const makeTex = (data) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.repeat.set(6, 6);
    tex.needsUpdate = true;
    return tex;
  };
  return { normalMap: makeTex(normData), roughnessMap: makeTex(roughData) };
}

function createStudioEnvScene() {
  const env = new THREE.Scene();
  // Soft mid-slate studio cyclorama prevents harsh dark-band reflections on curved chrome
  env.background = new THREE.Color(0x4a5468);
  const addPanel = (color, intensity, pos, size, rot = [0, 0, 0]) => {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.rotation.set(...rot);
    env.add(m);
  };
  // Broad, controlled studio softboxes for satin metal without blown-out glare
  addPanel(0xffffff, 1.55, [0, 7, 0.5], [14, 10], [Math.PI / 2, 0, 0]);
  addPanel(0xeef4ff, 1.05, [0, 2.5, 6.5], [14, 7], [0, Math.PI, 0]);
  addPanel(0xe6eefc, 0.98, [-6.5, 2.5, 2], [9, 7], [0, Math.PI * 0.5, 0]);
  addPanel(0xfaf4ec, 0.92, [6.5, 2.5, 2], [9, 7], [0, -Math.PI * 0.5, 0]);
  addPanel(0xc8dcff, 1.35, [-5.5, 3.5, -5.5], [9, 6], [0, Math.PI * 0.25, 0]);
  addPanel(0xdbe8ff, 1.15, [5.5, 3.2, -5.5], [9, 6], [0, -Math.PI * 0.25, 0]);
  addPanel(0x465062, 0.85, [0, -5, 0], [18, 18], [-Math.PI / 2, 0, 0]);
  return env;
}

function createPbrMaterials(clipPlane, { normalMap, roughnessMap }) {
  return {
    shell: new THREE.MeshPhysicalMaterial({
      color: 0x252b36,
      metalness: 0.56,
      roughness: 0.42,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.055, 0.055),
      clearcoat: 0.16,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.15,
      clippingPlanes: [clipPlane],
      side: THREE.DoubleSide,
    }),
    gear: new THREE.MeshStandardMaterial({
      color: 0x7c889e,
      metalness: 0.88,
      roughness: 0.28,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.075, 0.075),
      envMapIntensity: 1.4,
    }),
    chrome: new THREE.MeshPhysicalMaterial({
      color: 0x9aa6ba,
      metalness: 0.86,
      roughness: 0.3,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.035, 0.035),
      clearcoat: 0.1,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.92,
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xd97d45,
      metalness: 0.88,
      roughness: 0.24,
      normalMap,
      normalScale: new THREE.Vector2(0.045, 0.045),
      envMapIntensity: 1.35,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1b1e24, metalness: 0.08, roughness: 0.76 }),
    table: new THREE.MeshPhysicalMaterial({
      color: 0x202631,
      metalness: 0.48,
      roughness: 0.4,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.05, 0.05),
      clearcoat: 0.1,
      clearcoatRoughness: 0.35,
      envMapIntensity: 1.25,
    }),
    hole: new THREE.MeshBasicMaterial({ color: 0x06080b, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    ruler: new THREE.MeshStandardMaterial({
      color: 0xa4b0c4,
      metalness: 0.55,
      roughness: 0.3,
      envMapIntensity: 1.2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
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
  const replaceable = new THREE.Group();
  group.add(replaceable);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 3.2), mats.table);
  plate.position.y = -0.07;
  plate.receiveShadow = true;
  replaceable.add(plate);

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

  // Calibration cube pedestals at exact Reach, Pick, and Inspect P_FK targets (fallback if workcell.glb absent)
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
    replaceable.add(post, cube);
  }
  return { group, replaceable };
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

function createSectionCapTexture(size = 256) {
  // Balanced machined aluminum micro-grain (~0.48 mm/texel on 5.2 x 3.2 m cap)
  const data = new Uint8Array(size * size * 4);
  let seed = 4242;
  for (let i = 0; i < size * size; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const micro = ((seed >>> 24) % 44) - 22;
    const v = 166 + micro;
    const o = i * 4;
    data[o] = v - 4;
    data[o + 1] = v + 2;
    data[o + 2] = Math.min(255, v + 11);
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16;
  tex.repeat.set(42, 26);
  tex.needsUpdate = true;
  return tex;
}

function createStencilMaterials(clipPlane) {
  const base = {
    depthWrite: false,
    depthTest: false,
    colorWrite: false,
    clippingPlanes: [clipPlane],
    stencilWrite: true,
    stencilFunc: THREE.AlwaysStencilFunc,
  };
  return {
    back: new THREE.MeshBasicMaterial({
      ...base,
      side: THREE.BackSide,
      stencilFail: THREE.IncrementWrapStencilOp,
      stencilZFail: THREE.IncrementWrapStencilOp,
      stencilZPass: THREE.IncrementWrapStencilOp,
    }),
    front: new THREE.MeshBasicMaterial({
      ...base,
      side: THREE.FrontSide,
      stencilFail: THREE.DecrementWrapStencilOp,
      stencilZFail: THREE.DecrementWrapStencilOp,
      stencilZPass: THREE.DecrementWrapStencilOp,
    }),
  };
}

function attachStencilPair(mesh, stencilMats) {
  if (!mesh.isMesh || !mesh.geometry) return;
  const back = new THREE.Mesh(mesh.geometry, stencilMats.back);
  const front = new THREE.Mesh(mesh.geometry, stencilMats.front);
  back.renderOrder = 1;
  front.renderOrder = 1;
  back.frustumCulled = false;
  front.frustumCulled = false;
  mesh.add(back, front);
}

function createFloorGrid() {
  const geo = new THREE.PlaneGeometry(24, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColorMinor: { value: new THREE.Color(0x283044) },
      uColorMajor: { value: new THREE.Color(0x3a4560) },
      uOpacity: { value: 0.55 },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vXZ;
      uniform vec3 uColorMinor;
      uniform vec3 uColorMajor;
      uniform float uOpacity;
      float gridFactor(vec2 coord, float stepSize) {
        vec2 p = coord / stepSize;
        vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float minor = gridFactor(vXZ, 0.5);
        float major = gridFactor(vXZ, 2.0);
        float radial = smoothstep(10.5, 2.5, length(vXZ));
        float line = max(minor * 0.55, major);
        float alpha = line * radial * uOpacity;
        if (alpha < 0.004) discard;
        vec3 col = mix(uColorMinor, uColorMajor, major);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.74;
  return mesh;
}

function createClipFrame(clipPlane) {
  const S = 3.0;
  const group = new THREE.Group();
  group.rotation.y = Math.PI / 2;
  group.position.set(clipPlane.constant, 1.25, 0);

  // Translucent CAD laser-grid glass shader (stronger at perimeter, subtle in center)
  const glassMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x38bdf8) },
      uAccent: { value: new THREE.Color(0x8b5cf6) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uAccent;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * vec2(12.0, 12.0);
        vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
        float grid = 1.0 - min(min(g.x, g.y), 1.0);
        float edgeX = min(vUv.x, 1.0 - vUv.x);
        float edgeY = min(vUv.y, 1.0 - vUv.y);
        float borderGlow = smoothstep(0.08, 0.0, min(edgeX, edgeY));
        vec3 col = mix(uAccent, uColor, 0.65 + 0.35 * borderGlow);
        float alpha = 0.025 + grid * 0.055 + borderGlow * 0.11;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(S, S), glassMat);
  glass.renderOrder = 1;

  // Crisp 2.2px cyan border around the fixed square section frame
  const edgesGeo = new THREE.EdgesGeometry(glass.geometry);
  const borderGeo = new LineSegmentsGeometry().fromEdgesGeometry(edgesGeo);
  edgesGeo.dispose();
  const borderMat = new LineMaterial({
    color: 0x38bdf8,
    linewidth: 2.2,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  borderMat.resolution.set(window.innerWidth, window.innerHeight);
  const border = new LineSegments2(borderGeo, borderMat);
  border.renderOrder = 2;

  // Corner tick brackets + cutaway normal chevrons pointing toward the kept (-X world / -Z local) side
  const tickPts = [];
  const cLen = 0.18;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = sx * S * 0.5;
      const y = sy * S * 0.5;
      tickPts.push(x, y, 0.004, x - sx * cLen, y, 0.004);
      tickPts.push(x, y, 0.004, x, y - sy * cLen, 0.004);
    }
  }
  for (const cx of [-0.75, 0.75]) {
    const cy = S * 0.5;
    tickPts.push(cx, cy, 0, cx, cy, -0.14);
    tickPts.push(cx - 0.045, cy, -0.08, cx, cy, -0.14);
    tickPts.push(cx + 0.045, cy, -0.08, cx, cy, -0.14);
  }
  const tickGeo = new LineSegmentsGeometry().setPositions(tickPts);
  const tickMat = new LineMaterial({
    color: 0xc4b5fd,
    linewidth: 2.6,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  tickMat.resolution.set(window.innerWidth, window.innerHeight);
  const ticks = new LineSegments2(tickGeo, tickMat);
  ticks.renderOrder = 3;

  group.userData = { lineMats: [borderMat, tickMat] };
  group.add(glass, border, ticks);
  return group;
}

const DEFAULT_ARM_GLB = '/models/robotic/robotic_arm.glb';
const DEFAULT_WORKCELL_GLB = '/models/robotic/workcell.glb';

function resolveGlbMaterial(name, mats) {
  if (name.startsWith('Shell_')) return mats.shell;
  if (name.startsWith('Gear_')) return mats.gear;
  if (/Coil|Motor/i.test(name)) return mats.copper;
  if (/Cable|Rubber/i.test(name)) return mats.rubber;
  return mats.chrome;
}

/**
 * Blender .glb attachment hook: maps Part_BaseStatic & Part_J0..J3
 * onto the ARM_SPEC kinematic nodes, classifies Shell/Gear/Core/Gripper parts,
 * and hides the procedural placeholder once loaded.
 */
function attachOptionalGlb(url, { root, rootNode, jointNodes, glbGearDrives, proceduralParts, gripperRefs, isAlive, loadingManager }, mats, pickables, stencilMats) {
  if (!url) return Promise.resolve();
  proceduralParts.forEach((p) => (p.visible = false));
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  const loader = new GLTFLoader(loadingManager);
  loader.setDRACOLoader(draco);
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        const partNames = ['Part_BaseStatic', 'Part_J0_BaseYaw', 'Part_J1_Shoulder', 'Part_J2_Elbow', 'Part_J3_Wrist'];
        let attached = 0;
        const newPickables = [];
        const newGears = [];
        partNames.forEach((pName, idx) => {
          const part = gltf.scene.getObjectByName(pName);
          const target = idx === 0 ? rootNode : jointNodes[idx - 1];
          if (!part || !target) return;
          part.position.set(0, 0, 0);
          part.rotation.set(0, 0, 0);
          const shellMeshes = [];
          part.traverse((child) => {
            if (!child.isMesh) return;
            const isShell = child.name.startsWith('Shell_');
            const isGear = child.name.startsWith('Gear_');
            child.material = resolveGlbMaterial(child.name, mats);
            child.castShadow = true;
            child.receiveShadow = true;
            const category = isShell ? 'Shell' : isGear ? 'Gear' : child.name.startsWith('Gripper_') ? 'End-Effector' : 'Core';
            tagPart(child, child.name, category, Math.max(0, idx - 1), isShell);
            if (isShell) shellMeshes.push(child);
            newPickables.push(child);
            if (isGear && idx > 0) {
              const jIdx = idx - 1;
              const fallbackAxis = ARM_SPEC.joints[jIdx].axis;
              const spec = GLB_GEAR_DRIVES[child.name] || { axis: fallbackAxis, ratio: fallbackAxis === 'y' ? -2.0 : 2.0 };
              newGears.push({ mesh: child, jointIndex: jIdx, axis: spec.axis, ratio: spec.ratio });
            }
            if (child.name === 'Gripper_L') gripperRefs.left = child;
            if (child.name === 'Gripper_R') gripperRefs.right = child;
          });
          if (stencilMats) shellMeshes.forEach((m) => attachStencilPair(m, stencilMats));
          target.add(part);
          attached++;
        });
        if (attached > 0) {
          glbGearDrives.length = 0;
          glbGearDrives.push(...newGears);
          pickables.length = 0;
          pickables.push(...newPickables);
        }
      })
      .catch(() => {
        if (isAlive()) showAssetRetryBanner(root, 'robotic_arm.glb', runLoad);
      })
      .finally(() => draco.dispose());
  return runLoad();
}

function attachOptionalWorkcell(url, { root, scene, proceduralWorkcell, isAlive, loadingManager, onWorkcellLoaded }, mats) {
  if (!url) return Promise.resolve();
  if (proceduralWorkcell) proceduralWorkcell.visible = false;
  const draco = new DRACOLoader();
  draco.setDecoderPath('/draco/');
  const loader = new GLTFLoader(loadingManager);
  loader.setDRACOLoader(draco);
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        const wc = gltf.scene.getObjectByName('Workcell_Root') || gltf.scene;
        wc.traverse((child) => {
          if (!child.isMesh) return;
          if (/Holes/i.test(child.name)) {
            child.material = mats.hole;
            child.position.y += 0.0015;
          } else if (/Ruler/i.test(child.name)) {
            child.material = mats.ruler;
            child.position.y += 0.0025;
          } else if (child.name.startsWith('Table_')) {
            child.material = mats.table;
          } else if (/Optics/i.test(child.name)) {
            child.material = mats.copper;
          } else if (/Target|Reticle|Sensor/i.test(child.name)) {
            child.material = mats.gear;
          } else {
            child.material = mats.chrome;
          }
          child.castShadow = !/Holes|Ruler/i.test(child.name);
          child.receiveShadow = true;
        });
        scene.add(wc);
        onWorkcellLoaded?.(wc);
      })
      .catch(() => {
        if (isAlive()) showAssetRetryBanner(root, 'workcell.glb', runLoad);
      })
      .finally(() => draco.dispose());
  return runLoad();
}

export default {
  id: 'robotic-arm',
  title: 'Robotic Arm',
  async mount({ root, sm, loadingManager }) {
    const renderer = sm.renderer;
    root.innerHTML = caseStudy({
      kicker: 'Pillar 03 // Forward &amp; Inverse Kinematics &middot; Cutaway Digital Twin',
      title: 'Articulated Robotic Arm',
      subtitle: 'Studio-lit 4-DOF digital twin on an optical breadboard &mdash; Float64 FK/IK, draggable calibration stations, selective shell cutaway, and horizontal reach &amp; nominal static-moment telemetry.',
      controls: `
        ${ARM_SPEC.joints.map((j, i) => `<label>${j.name}<input type="range" data-j="${i}" min="${j.limitsDeg[0]}" max="${j.limitsDeg[1]}" value="0" step="1"/><output id="ra-o${i}">0°</output></label>`).join('')}
        <label>Clip offset <input id="ra-clip" type="range" min="-2.4" max="2.4" step="0.01" value="0.00"/><output id="ra-clip-o">0.00 m</output></label>
        <label>Clip angle Y <input id="ra-clip-yaw" type="range" min="-180" max="180" step="1" value="0"/><output id="ra-clip-yaw-o">0°</output></label>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Cutaway</span>
          <div class="row" id="ra-cutaway">
            <button id="ra-clip-align" data-tip="Align section plane longitudinally along current arm yaw">Align to Arm</button>
            <button id="ra-clip-flip" data-tip="Flip which half of the outer shell is clipped">Flip Side</button>
            <button id="ra-clip-reset" data-tip="Reset clipping plane to origin (0.00 m, 0°)">Reset Clip</button>
          </div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Target pose</span>
          <div class="hud-cta-grid-4" id="ra-poses">${Object.keys(ARM_POSES_DEG).map((p) => `<button data-p="${p}" class="${p === 'Home' ? 'on' : ''}" data-tip="${POSE_TIPS[p]}">${POSE_LABELS[p]}</button>`).join('')}</div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Overlays</span>
          <div class="row" id="ra-toggles">
            <button id="ra-vec-toggle" class="on" data-tip="Violet joint skeleton &amp; emerald triad">Kinematic Vectors</button>
            <button id="ra-traj-toggle" class="on" data-tip="Sweeping 3D end-effector path">Trajectory Trail</button>
          </div>
        </div>
        <div class="hud-cta-row">
          <span class="hud-cta-label">Stations</span>
          <div class="row" id="ra-stations">
            <button id="ra-snap-toggle" class="on" data-tip="Snap dragged pedestals to 0.15 m breadboard holes">Grid Snap</button>
            <button id="ra-reset-stations" data-tip="Restore canonical station positions">Reset Stations</button>
          </div>
        </div>
        <div id="ra-station-warn" class="hud-warn" style="display:none;"></div>
        <p class="muted mono" style="margin:6px 0 0;font-size:11px;color:var(--text-subtle)">Controls: <span class="hint-fine">Drag: orbit · Right-drag: pan · Scroll: zoom · Drag pedestals</span><span class="hint-coarse">1-finger orbit · 2-finger pan &amp; zoom · Drag pedestals</span></p>
        <div class="hud-section-divider">// KINEMATIC &amp; SCENE GRAPH VALIDATION</div>
        <table class="metrics" id="ra-metrics"></table>
        <table class="metrics" id="ra-hud"><tr><td class="muted">Click a shell or internal gear to inspect</td><td></td></tr></table>`,
      stages: {
        Problem: '<p>Articulated mechanisms chain local transforms where any frame error propagates to the end-effector, while opaque housings hide internal harmonic drives and static presets fail to show how workspace limits and reach reshape joint lever-arm loads.</p>',
        Objective: '<p>Build a studio-lit 4-DOF digital twin combining live Float64 FK validation, closed-form 4-DOF IK over draggable breadboard stations, X-ray kinematic overlays, a rotatable selective shell cutaway, and through-shell part telemetry.</p>',
        'Technical Approach': `<ul><li><code>T0n = T01 &middot; T12 &middot; &hellip; &middot; T(n&minus;1)n</code>, <code>T = Translate(offset) &middot; Rot(axis, &theta;)</code>, Float64 pure JS; <code>e = &Vert;P_FK &minus; P_three&Vert;&sub2; &le; 10&supmin;&sup9; m</code>.</li>
          <li>Closed-form 4-DOF positional IK (<code>solveArmIK</code>, <code>&le; 10&supmin;&sup6; m</code>) evaluates yaw, wrist-pitch, and elbow-up/down branches over draggable stations with <code>0.15 m</code> M6 breadboard grid snap, base keep-out (<code>r &ge; 0.55 m</code>), and <code>1.87 m</code> reach guardrails.</li>
          <li>Rotatable/flippable <code>Shell_*</code> cutaway with stencil cross-section caps exposes meshing <code>Gear_*</code> / <code>Core_*</code> internals; through-shell Raycaster reports horizontal reach <code>L_&perp;,i</code> &amp; nominal static moment <code>&tau;_i = |a_i &middot; (r_i &times; F)|</code> (end-effector payload only; <code>0 N&middot;m</code> on vertical base yaw).</li></ul>`,
        Implementation: '<p class="muted">UV-mapped Draco <code>.glb</code> CAD assemblies (arm + optical breadboard workcell) with procedural brushed-metal normal/roughness maps, wrap-around studio PMREM lighting, violet/emerald FK overlays, and GSAP + IK trajectory animation.</p>',
        Evaluation: '<p>Live FK-vs-<code>matrixWorld</code> consistency residual, IK reachability status, and joint reach &amp; static-moment telemetry are shown above and exported to <code>window.__STELLALAB_TELEMETRY__</code>, verified by <code>verify-3d-math</code> and <code>node --test</code>.</p>',
        Limitations: '<ul><li>4-DOF IK solves target position with constrained wrist pitch (not arbitrary 6-DOF orientation); no rigid-body dynamics, link self-weight inertia, or obstacle collision physics.</li><li>Selective shell cutaway renders stencil cross-section caps on manifold <code>Shell_*</code> walls while keeping internal 3D gears and shafts exposed.</li></ul>',
      },
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d12);
    scene.fog = new THREE.FogExp2(0x0b0d12, 0.065);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = createStudioEnvScene();
    const envRT = pmrem.fromScene(envScene, 0.035);
    scene.environment = envRT.texture;
    disposeObject(envScene);
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xc2d4f0, 0x242a38, 0.75);
    const key = new THREE.DirectionalLight(0xf6f8ff, 2.2);
    key.position.set(3.4, 5.8, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -2.8;
    key.shadow.camera.right = 2.8;
    key.shadow.camera.top = 2.8;
    key.shadow.camera.bottom = -2.8;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.015;
    const fill = new THREE.DirectionalLight(0xeef3ff, 1.0);
    fill.position.set(-3.2, 2.4, 4.2);
    const rim = new THREE.DirectionalLight(0xc4d8ff, 2.0);
    rim.position.set(-3.8, 3.4, -3.6);
    const kicker = new THREE.DirectionalLight(0xe2e8f0, 1.0);
    kicker.position.set(3.2, 2.2, -3.4);
    scene.add(hemi, key, fill, rim, kicker);

    const floorGrid = createFloorGrid();
    scene.add(floorGrid);

    const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.0);
    const metalMaps = createBrushedMetalMaps();
    const mats = createPbrMaterials(clipPlane, metalMaps);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      const bg = dark ? 0x0b0d12 : 0xf2f3f6;
      scene.background.setHex(bg);
      scene.fog.color.setHex(bg);
      scene.fog.density = dark ? 0.065 : 0.04;
      scene.environmentIntensity = dark ? 1.05 : 1.0;
      floorGrid.material.uniforms.uColorMinor.value.setHex(dark ? 0x3a4766 : 0xc2c8d4);
      floorGrid.material.uniforms.uColorMajor.value.setHex(dark ? 0x6277a8 : 0x949eb0);
      floorGrid.material.uniforms.uOpacity.value = dark ? 0.72 : 0.65;
      hemi.intensity = dark ? 0.75 : 0.9;
      key.intensity = dark ? 2.05 : 2.1;
      fill.intensity = dark ? 0.95 : 1.05;
      rim.color.setHex(dark ? 0xc4d8ff : 0xeef4ff);
      rim.intensity = dark ? 1.85 : 1.15;
      kicker.intensity = dark ? 0.95 : 0.75;
      mats.shell.color.setHex(dark ? 0x6f7c94 : 0x1e242e);
      mats.shell.envMapIntensity = dark ? 1.25 : 1.0;
      mats.gear.color.setHex(dark ? 0x353d4b : 0x5d677a);
      mats.chrome.color.setHex(dark ? 0x566278 : 0x9aa6ba);
      mats.chrome.envMapIntensity = dark ? 1.05 : 0.88;
      mats.copper.color.setHex(dark ? 0xc46d3b : 0xd97d45);
      mats.table.color.setHex(dark ? 0x262e3c : 0x1b202a);
      mats.ruler.color.setHex(dark ? 0x94a2b8 : 0x7c8799);
    };
    syncSceneTheme(getTheme());
    const offTheme = onThemeChange(syncSceneTheme);

    const stencilMats = createStencilMaterials(clipPlane);
    const { group: breadboardGroup, replaceable: proceduralWorkcell } = buildOpticalBreadboard(mats);
    scene.add(breadboardGroup);
    const clipFrame = createClipFrame(clipPlane);
    const capTex = createSectionCapTexture();
    const capPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 3.2),
      new THREE.MeshStandardMaterial({
        map: capTex,
        metalness: 0.78,
        roughness: 0.34,
        bumpMap: capTex,
        bumpScale: 0.0022,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      }),
    );
    capPlane.rotation.y = -Math.PI / 2;
    capPlane.position.set(clipPlane.constant, 1.25, 0);
    capPlane.renderOrder = 2;

    const highlightCapPlane = new THREE.Mesh(
      capPlane.geometry,
      new THREE.MeshStandardMaterial({
        map: capTex,
        color: 0xc8b8ff,
        emissive: 0x6c4cf5,
        emissiveIntensity: 0.72,
        metalness: 0.65,
        roughness: 0.34,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      }),
    );
    highlightCapPlane.rotation.y = -Math.PI / 2;
    highlightCapPlane.position.set(clipPlane.constant, 1.25, 0);
    highlightCapPlane.renderOrder = 4;
    highlightCapPlane.visible = false;
    const clipGroup = new THREE.Group();
    clipGroup.add(clipFrame, capPlane, highlightCapPlane);
    scene.add(clipGroup);

    // Build ARM_SPEC kinematic hierarchy + detailed CAD placeholder parts
    const pickables = [];
    const jointNodes = [];
    const jointGears = [];
    const glbGearDrives = [];
    const proceduralParts = [];
    const rootNode = new THREE.Object3D();
    scene.add(rootNode);

    const baseShell = tagPart(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, 0.2, 40), mats.shell), 'Base housing shell', 'Outer Shell', 0, true);
    baseShell.position.y = 0.1;
    const baseBearing = tagPart(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 12, 32), mats.chrome), 'Base slew bearing', 'Internal Core', 0, false);
    baseBearing.rotation.x = Math.PI / 2;
    baseBearing.position.y = 0.18;
    rootNode.add(baseShell, baseBearing);
    proceduralParts.push(baseShell, baseBearing);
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
      proceduralParts.push(asm.group);
      jointGears.push(asm.gear);
      parent = node;
    });

    const endEffector = new THREE.Object3D();
    endEffector.position.set(...ARM_SPEC.endEffectorOffset);
    endEffector.name = 'End-effector';
    parent.add(endEffector);

    const wristActuator = tagPart(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.07, 20), mats.chrome), 'Gripper actuator core', 'End-Effector', 3, false);
    wristActuator.position.y = -0.04;
    const jawGeo = new THREE.BoxGeometry(0.036, 0.095, 0.022);
    const jawL = tagPart(new THREE.Mesh(jawGeo, mats.chrome), 'Gripper jaw L', 'End-Effector', 3, false);
    const jawR = tagPart(new THREE.Mesh(jawGeo, mats.chrome), 'Gripper jaw R', 'End-Effector', 3, false);
    jawL.position.set(0, 0.01, -0.045);
    jawR.position.set(0, 0.01, 0.045);
    endEffector.add(wristActuator, jawL, jawR);
    proceduralParts.push(wristActuator, jawL, jawR);
    pickables.push(wristActuator, jawL, jawR);

    const gripperRefs = { left: jawL, right: jawR };
    let alive = true;
    const isAlive = () => alive;
    const bust = import.meta.env?.DEV ? `?t=${Date.now()}` : '';
    const armGlbUrl = typeof window !== 'undefined' && window.__STELLALAB_ROBOTIC_GLB__ !== undefined
      ? window.__STELLALAB_ROBOTIC_GLB__
      : `${DEFAULT_ARM_GLB}${bust}`;
    const workcellGlbUrl = typeof window !== 'undefined' && window.__STELLALAB_WORKCELL_GLB__ !== undefined
      ? window.__STELLALAB_WORKCELL_GLB__
      : `${DEFAULT_WORKCELL_GLB}${bust}`;
    const stations = {};
    for (const key of ['Reach', 'Pick', 'Inspect']) {
      const def = endEffectorPosition(ARM_POSES_DEG[key].map((d) => d * D2R));
      stations[key] = { id: key, obj: null, defaultPos: def, pos: [...def] };
    }
    const stationPickables = [];
    const stationRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.11, 32),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    stationRing.rotation.x = -Math.PI / 2;
    stationRing.position.y = 0.006;
    stationRing.visible = false;
    scene.add(stationRing);

    const onWorkcellLoaded = (wc) => {
      stationPickables.length = 0;
      for (const key of ['Reach', 'Pick', 'Inspect']) {
        const st = wc.getObjectByName(`Station_${key}`);
        if (!st) continue;
        stations[key].obj = st;
        st.traverse((child) => {
          if (!child.isMesh) return;
          child.userData.stationId = key;
          stationPickables.push(child);
        });
      }
    };

    const armGlbPromise = attachOptionalGlb(armGlbUrl, { root, rootNode, jointNodes, glbGearDrives, proceduralParts, gripperRefs, isAlive, loadingManager }, mats, pickables, stencilMats);
    const workcellGlbPromise = attachOptionalWorkcell(workcellGlbUrl, { root, scene, proceduralWorkcell, isAlive, loadingManager, onWorkcellLoaded }, mats);

    const overlays = buildKinematicOverlays(scene);
    const angles = ARM_SPEC.joints.map(() => 0);
    const setAngles = () => {
      jointNodes.forEach((n, i) => {
        n.rotation.set(0, 0, 0);
        n.rotation[ARM_SPEC.joints[i].axis] = angles[i] * D2R;
        if (!glbGearDrives.length && jointGears[i]) {
          const sign = ARM_SPEC.joints[i].axis === 'y' ? -1 : 1;
          jointGears[i].rotation.y = sign * angles[i] * 2 * D2R;
        }
      });
      for (const g of glbGearDrives) {
        g.mesh.rotation[g.axis] = angles[g.jointIndex] * g.ratio * D2R;
      }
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
    let selectedOutline = null;
    let selectedCapPair = null;
    const clearHighlight = () => {
      highlightCapPlane.visible = false;
      if (lastPick && selectedCapPair) {
        lastPick.remove(selectedCapPair.back, selectedCapPair.front);
        selectedCapPair = null;
      }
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
      document.getElementById('ra-hud').innerHTML = `
        <tr><td>Part</td><td>${obj.name} <span class="muted">(${obj.userData?.category ?? 'Component'})</span></td></tr>
        <tr><td>Joint frame</td><td>${jt.name} &middot; ${(jt.travelRatio * 100).toFixed(0)}% travel</td></tr>
        <tr><td>Origin [X, Y, Z]</td><td>${jt.position.map((v) => v.toFixed(3)).join(', ')} m</td></tr>
        <tr><td>Lever arm / Moment</td><td>${jt.leverArm.toFixed(3)} m &middot; ${jt.axis === 'y' ? '0.0 N&middot;m (yaw)' : `${jt.staticTorqueNm.toFixed(1)} N&middot;m (${(jt.loadRatio * 100).toFixed(0)}%)`}</td></tr>`;
    };

    const update = (pushTrail = false) => {
      setAngles();
      const m = measure(angles);
      overlays.updateKinematics(m.rad);
      if (pushTrail) overlays.pushTrailPoint(m.pFK);
      document.getElementById('ra-metrics').innerHTML = `
        <tr><td>P_FK (pure JS)</td><td>${m.pFK.map((x) => x.toFixed(4)).join(', ')}</td></tr>
        <tr><td>P_three (matrixWorld)</td><td>${m.pThree.map((x) => x.toFixed(4)).join(', ')}</td></tr>
        <tr><td>e = ‖P_FK − P_three‖₂</td><td class="${m.e <= 1e-5 ? 'pass' : 'fail'}">${fmt(m.e)} m</td></tr>
        <tr><td>max e (${VALIDATION_CONFIGS_DEG.length} configs)</td><td class="${validationMax <= 1e-5 ? 'pass' : 'fail'}">${fmt(validationMax)} m</td></tr>`;
      ARM_SPEC.joints.forEach((_, i) => { document.getElementById(`ra-o${i}`).textContent = `${Math.round(angles[i])}°`; });
      if (lastPick) showHud(lastPick);
      setRouteMetrics('robotic-arm', { anglesDeg: [...angles], pFK: m.pFK, pThree: m.pThree, fkError: m.e, fkErrorValidationMax: validationMax });
    };

    const sliders = [...root.querySelectorAll('input[data-j]')];
    const syncSliders = () => sliders.forEach((s, i) => (s.value = angles[i]));
    sliders.forEach((s) => s.addEventListener('input', () => {
      ctx.poseTween?.kill();
      root.querySelectorAll('#ra-poses button').forEach((btn) => btn.classList.remove('on'));
      angles[+s.dataset.j] = +s.value;
      update(true);
    }));

    const gripperState = { open: 0 };
    const syncGripper = () => {
      const offset = 0.042 + gripperState.open * 0.032;
      if (gripperRefs.left) gripperRefs.left.position.z = -offset;
      if (gripperRefs.right) gripperRefs.right.position.z = offset;
    };

    const warnEl = root.querySelector('#ra-station-warn');
    const setStationWarn = (msg) => {
      if (!warnEl) return;
      warnEl.textContent = msg || '';
      warnEl.style.display = msg ? 'block' : 'none';
    };

    let activePose = 'Home';
    let snapEnabled = true;

    const animateToAngles = (target) => {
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
    };

    const solvePoseForStation = (poseName) => {
      if (poseName === 'Home') return ARM_POSES_DEG.Home;
      const st = stations[poseName];
      if (!st) return ARM_POSES_DEG[poseName];
      const moved = Math.hypot(st.pos[0] - st.defaultPos[0], st.pos[2] - st.defaultPos[2]) > 1e-4;
      if (!moved) return ARM_POSES_DEG[poseName];
      const ik = solveArmIK(st.pos, { referenceDeg: angles });
      return ik.reachable ? ik.anglesDeg : null;
    };

    root.querySelector('#ra-poses').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      activePose = b.dataset.p;
      root.querySelectorAll('#ra-poses button').forEach((btn) => btn.classList.toggle('on', btn === b));
      const target = solvePoseForStation(activePose);
      if (!target) {
        setStationWarn(`Station ${POSE_LABELS[activePose]} is outside 4-DOF arm reach.`);
        return;
      }
      setStationWarn('');
      animateToAngles(target);
    });

    root.querySelector('#ra-snap-toggle').addEventListener('click', (e) => {
      snapEnabled = e.currentTarget.classList.toggle('on');
    });

    root.querySelector('#ra-reset-stations').addEventListener('click', () => {
      for (const key of ['Reach', 'Pick', 'Inspect']) {
        const st = stations[key];
        st.pos = [...st.defaultPos];
        st.obj?.position.set(...st.defaultPos);
      }
      setStationWarn('');
      if (activePose !== 'Home') animateToAngles(ARM_POSES_DEG[activePose]);
    });

    const clipInput = root.querySelector('#ra-clip');
    const clipYawInput = root.querySelector('#ra-clip-yaw');
    const clipOut = root.querySelector('#ra-clip-o');
    const clipYawOut = root.querySelector('#ra-clip-yaw-o');
    const syncClipPlane = () => {
      const d = +clipInput.value;
      const yawDeg = +clipYawInput.value;
      const yawRad = yawDeg * D2R;
      const cosY = Math.cos(yawRad);
      const sinY = Math.sin(yawRad);
      // Rotate around (0,0,0) first, then translate along rotated local normal by d
      clipGroup.position.set(0, 0, 0);
      clipGroup.rotation.y = yawRad;
      clipPlane.normal.set(-cosY, 0, sinY);
      clipPlane.constant = d;

      clipFrame.position.set(d, 1.25, 0);
      capPlane.position.x = d;
      highlightCapPlane.position.x = d;

      const active = d < CLIP_OFF;
      clipFrame.visible = active;
      capPlane.visible = active;
      highlightCapPlane.visible = active && Boolean(selectedCapPair);
      clipOut.textContent = d >= CLIP_OFF ? 'off' : `${d.toFixed(2)} m`;
      clipYawOut.textContent = `${Math.round(yawDeg)}°`;
    };
    clipInput.addEventListener('input', syncClipPlane);
    clipYawInput.addEventListener('input', () => {
      // Snap offset back to origin (0,0,0) before rotating yaw
      clipInput.value = '0.00';
      syncClipPlane();
    });
    syncClipPlane();

    const wrapDeg180 = (deg) => {
      let a = ((deg + 180) % 360 + 360) % 360 - 180;
      return a === -180 ? 180 : a;
    };
    root.querySelector('#ra-clip-align').addEventListener('click', () => {
      clipInput.value = '0.00';
      clipYawInput.value = String(Math.round(wrapDeg180(angles[0] - 90)));
      syncClipPlane();
    });
    root.querySelector('#ra-clip-flip').addEventListener('click', () => {
      const d = +clipInput.value;
      if (d < CLIP_OFF) clipInput.value = (-d).toFixed(2);
      clipYawInput.value = String(Math.round(wrapDeg180(+clipYawInput.value + 180)));
      syncClipPlane();
    });
    root.querySelector('#ra-clip-reset').addEventListener('click', () => {
      clipInput.value = '0.00';
      clipYawInput.value = '0';
      syncClipPlane();
    });

    root.querySelector('#ra-vec-toggle').addEventListener('click', (e) => {
      const on = e.currentTarget.classList.toggle('on');
      overlays.overlay.visible = on;
    });
    root.querySelector('#ra-traj-toggle').addEventListener('click', (e) => {
      const on = e.currentTarget.classList.toggle('on');
      overlays.trajLine.visible = on;
    });

    // Station drag-to-snap + Through-shell Raycaster picking on clean left-click release
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPt = new THREE.Vector3();
    let downPt = null;
    let draggingStation = null;
    let dragLastValid = null;

    const getOtherStationsMap = (excludeId) => {
      const m = {};
      for (const [k, s] of Object.entries(stations)) {
        if (k !== excludeId) m[k] = s.pos;
      }
      return m;
    };

    const onDown = (e) => {
      if (e.button !== 0 || e.target !== renderer.domElement) {
        downPt = null;
        return;
      }
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      const stHit = raycaster.intersectObjects(stationPickables, false)[0];
      if (stHit?.object?.userData?.stationId) {
        draggingStation = stations[stHit.object.userData.stationId];
        dragLastValid = [...draggingStation.pos];
        controls.enabled = false;
        renderer.domElement.style.cursor = 'grabbing';
        stationRing.position.set(draggingStation.pos[0], 0.006, draggingStation.pos[2]);
        stationRing.material.color.setHex(0x6ee7b7);
        stationRing.visible = true;
        downPt = null;
        return;
      }
      downPt = { x: e.clientX, y: e.clientY };
    };

    const onMove = (e) => {
      if (!draggingStation || !draggingStation.obj) {
        if (e.target === renderer.domElement && stationPickables.length > 0) {
          const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
          ndc.set(p.x, p.y);
          raycaster.setFromCamera(ndc, camera);
          const hovered = raycaster.intersectObjects(stationPickables, false)[0];
          renderer.domElement.style.cursor = hovered ? 'grab' : '';
        }
        return;
      }
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(tablePlane, hitPt)) return;

      const { minX, maxX, minZ, maxZ } = STATION_CONSTRAINTS.tableBounds;
      const cx = Math.max(minX, Math.min(maxX, hitPt.x));
      const cz = Math.max(minZ, Math.min(maxZ, hitPt.z));
      const [nx, nz] = snapEnabled ? snapToBreadboardGrid(cx, cz) : [cx, cz];
      const candPos = [nx, draggingStation.pos[1], nz];
      draggingStation.obj.position.set(...candPos);
      stationRing.position.set(nx, 0.006, nz);

      const check = validateStationPlacement(draggingStation.id, candPos, getOtherStationsMap(draggingStation.id));
      stationRing.material.color.setHex(check.valid ? 0x6ee7b7 : 0xf87171);
      if (check.valid) {
        dragLastValid = candPos;
        setStationWarn('');
      } else {
        const msg = check.message.replace(/\b(Reach|Pick|Inspect)\b/g, (k) => POSE_LABELS[k] || k);
        setStationWarn(msg);
      }
    };

    const onUp = (e) => {
      if (draggingStation) {
        const st = draggingStation;
        draggingStation = null;
        controls.enabled = true;
        renderer.domElement.style.cursor = '';
        stationRing.visible = false;
        st.pos = [...dragLastValid];
        st.obj?.position.set(...dragLastValid);
        setStationWarn('');
        if (activePose === st.id) {
          const solved = solvePoseForStation(st.id);
          if (solved) animateToAngles(solved);
        }
        return;
      }
      const start = downPt;
      downPt = null;
      if (!start || e.button !== 0 || e.target !== renderer.domElement) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
      const p = clientToNdc(e.clientX, e.clientY, renderer.domElement.getBoundingClientRect());
      ndc.set(p.x, p.y);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster
        .intersectObjects(pickables, false)
        .find((h) => !h.object.userData?.isShell || clipPlane.distanceToPoint(h.point) >= 0);
      if (!hit) {
        clearHighlight();
        lastPick = null;
        document.getElementById('ra-hud').innerHTML = '<tr><td class="muted">Click a shell or internal gear to inspect</td><td></td></tr>';
        return;
      }
      clearHighlight();
      lastPick = hit.object;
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
        clipping: true,
        clippingPlanes: lastPick.userData?.isShell ? [clipPlane] : [],
      });
      lineMat.resolution.set(window.innerWidth, window.innerHeight);
      selectedOutline = new LineSegments2(lineGeo, lineMat);
      selectedOutline.renderOrder = 5;
      lastPick.add(selectedOutline);

      if (lastPick.userData?.isShell) {
        const back = new THREE.Mesh(lastPick.geometry, stencilMats.back);
        const front = new THREE.Mesh(lastPick.geometry, stencilMats.front);
        back.renderOrder = 3;
        front.renderOrder = 3;
        back.frustumCulled = false;
        front.frustumCulled = false;
        lastPick.add(back, front);
        selectedCapPair = { back, front };
        highlightCapPlane.position.x = clipPlane.constant;
        highlightCapPlane.visible = clipPlane.constant < CLIP_OFF;
      }
      showHud(lastPick);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);

    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
    const portrait = innerHeight > innerWidth;
    camera.position.set(portrait ? 3.7 : 3.1, portrait ? 2.65 : 2.35, portrait ? 4.05 : 3.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.05, 0);
    controls.enableDamping = true;
    controls.minDistance = 0.45;
    controls.maxDistance = 12;
    // Keep camera above the y=0 optical breadboard surface
    const MIN_CAMERA_Y = 0.08;
    const clampOrbitToTable = () => {
      if (controls.target.y < MIN_CAMERA_Y) controls.target.y = MIN_CAMERA_Y;
      const dist = Math.max(camera.position.distanceTo(controls.target), 1e-4);
      controls.maxPolarAngle = Math.acos(THREE.MathUtils.clamp((MIN_CAMERA_Y - controls.target.y) / dist, -1, 1));
    };
    clampOrbitToTable();

    const applyViewOffset = (w, h) => {
      if (selectedOutline?.material?.resolution) selectedOutline.material.resolution.set(w, h);
      clipFrame.userData?.lineMats?.forEach((m) => m.resolution.set(w, h));
      applyHudViewOffset(camera, root, w, h);
    };

    update(false);
    ctx = { scene, envRT, controls, onDown, onMove, onUp, offTheme, renderer, camera, clearHighlight, cancelLoad: () => { alive = false; } };
    sm.setView({
      scene,
      camera,
      update: () => {
        clampOrbitToTable();
        controls.update();
      },
      resize: applyViewOffset,
    });

    await Promise.all([armGlbPromise, workcellGlbPromise]);
    if (!alive) return;
    setAngles();
    update();
  },
  unmount() {
    if (!ctx) return;
    ctx.cancelLoad?.();
    ctx.offTheme?.();
    ctx.poseTween?.kill();
    ctx.gripTween?.kill();
    ctx.clearHighlight();
    gsap.killTweensOf(ctx.camera.position);
    ctx.renderer.domElement.removeEventListener('pointerdown', ctx.onDown);
    ctx.renderer.domElement.removeEventListener('pointermove', ctx.onMove);
    ctx.renderer.domElement.removeEventListener('pointerup', ctx.onUp);
    ctx.renderer.domElement.removeEventListener('pointercancel', ctx.onUp);
    ctx.controls.dispose();
    ctx.scene.environment = null;
    ctx.envRT.dispose();
    disposeObject(ctx.scene);
    ctx = null;
  },
};
