import * as THREE from 'three';
import { ARM_SPEC, forwardKinematics } from '../../math/roboticArmFK.js';
import { TRAJ_MAX_PTS } from './constants.js';

export function buildKinematicOverlays(scene) {
  const overlay = new THREE.Group();
  overlay.renderOrder = 10;

  // Skeleton, nodes and arcs depth-test against stations/table (the X-ray arm does not write depth);
  // only the small end-effector triad ignores depth so it stays readable inside the gripper.
  const lineMat = (color, opacity = 0.9, depthTest = true) =>
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest });
  const meshMat = (color, opacity = 0.9, depthTest = true) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest });

  // Color-coded kinematic skeleton chain: Base(0,0,0) -> P0 -> P1 -> P2 -> P3 -> P_FK (6 vertices)
  const skelPos = new Float32Array(6 * 3);
  const jointColors = [0xf59e0b, 0xa855f7, 0x34d399, 0xa3e635];
  const nodeHexes = [0x38bdf8, ...jointColors, 0x7ee787];
  const skelCol = new Float32Array(6 * 3);
  nodeHexes.forEach((hex, idx) => {
    const c = new THREE.Color(hex);
    skelCol[idx * 3] = c.r;
    skelCol[idx * 3 + 1] = c.g;
    skelCol[idx * 3 + 2] = c.b;
  });
  const skelGeo = new THREE.BufferGeometry();
  skelGeo.setAttribute('position', new THREE.BufferAttribute(skelPos, 3).setUsage(THREE.DynamicDrawUsage));
  skelGeo.setAttribute('color', new THREE.BufferAttribute(skelCol, 3));
  const skelLine = new THREE.Line(
    skelGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: true }),
  );
  skelLine.renderOrder = 10;
  overlay.add(skelLine);

  const nodeGeo = new THREE.SphereGeometry(0.026, 14, 14);
  const jointMarkers = ARM_SPEC.joints.map((_, i) => {
    const m = new THREE.Mesh(nodeGeo, meshMat(jointColors[i] ?? 0xa899fa, 0.95));
    m.renderOrder = 11;
    overlay.add(m);
    return m;
  });

  // Dynamic angular deflection arcs (θ0..θ3)
  const arcSegments = 24;
  const angleArcs = ARM_SPEC.joints.map((_, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((arcSegments + 1) * 3), 3));
    const l = new THREE.Line(g, lineMat(jointColors[i] ?? 0x826df6, 0.72));
    l.renderOrder = 10;
    overlay.add(l);
    return l;
  });

  // Emerald End-Effector Triad + Gimbal Rings driven by T0n
  const triad = new THREE.Group();
  triad.matrixAutoUpdate = false;
  const makeAxis = (dir, color) => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), dir]);
    const l = new THREE.Line(g, lineMat(color, 0.95, false));
    l.renderOrder = 12;
    return l;
  };
  triad.add(
    makeAxis(new THREE.Vector3(0.22, 0, 0), 0xf87171),
    makeAxis(new THREE.Vector3(0, 0.22, 0), 0x7ee787),
    makeAxis(new THREE.Vector3(0, 0, 0.22), 0x6fd3ff),
  );
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.0035, 8, 36), meshMat(0x7ee787, 0.55, false));
    ring.rotation.set(...rot);
    ring.renderOrder = 11;
    triad.add(ring);
  }
  const eeCore = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), meshMat(0x7ee787, 1.0, false));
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
