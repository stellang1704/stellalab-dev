import * as THREE from 'three';
import { STATION_CONSTRAINTS, STATION_DEFAULTS } from '../../math/roboticArmFK.js';

/** The gripper-down reach ring, plus a simple table and stations that show only if workcell.glb fails. */
export function buildOpticalBreadboard(mats) {
  const group = new THREE.Group();
  const replaceable = new THREE.Group();
  group.add(replaceable);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(4, 0.09, 4), mats.table);
  plate.position.y = -0.045;
  plate.receiveShadow = true;
  replaceable.add(plate);

  // Dashed violet workspace reach ring
  const envPts = [];
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    const r = STATION_CONSTRAINTS.maxReachRadius;
    envPts.push(new THREE.Vector3(Math.cos(a) * r, 0.003, Math.sin(a) * r));
  }
  const envLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(envPts),
    new THREE.LineDashedMaterial({ color: 0x826df6, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.85 }),
  );
  envLine.computeLineDistances();
  group.add(envLine);

  const cubeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const cubeEdges = new THREE.EdgesGeometry(cubeGeo);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.75 });
  for (const [tx, ty, tz] of Object.values(STATION_DEFAULTS)) {
    const postH = ty - 0.04;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.09, postH, 20), mats.chrome);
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
