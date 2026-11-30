import * as THREE from 'three';
import { ARM_POSES_DEG, endEffectorPosition } from '../../math/roboticArmFK.js';
import { D2R } from './constants.js';

export function buildOpticalBreadboard(mats) {
  const group = new THREE.Group();
  const replaceable = new THREE.Group();
  group.add(replaceable);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 3.6), mats.table);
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
