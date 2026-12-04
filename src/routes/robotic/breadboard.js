import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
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
  const r = STATION_CONSTRAINTS.maxReachRadius;
  // A whole number of dashes around the ring, and a closing point instead of a LineLoop (whose last
  // segment restarts the dash distance), so the dash pattern meets cleanly where the circle closes.
  const period = (2 * Math.PI * r) / Math.round((2 * Math.PI * r) / 0.2);
  const SEGMENTS = 256;
  const envPts = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    envPts.push(Math.cos(a) * r, 0.003, Math.sin(a) * r);
  }
  // A screen-space line a few pixels wide: plain GL lines are always one pixel and vanish at distance.
  const envGeometry = new LineGeometry();
  envGeometry.setPositions(envPts);
  const envLine = new Line2(
    envGeometry,
    new LineMaterial({ color: 0x826df6, linewidth: 2.6, dashed: true, dashSize: period * 0.6, gapSize: period * 0.4, transparent: true, opacity: 0.9 }),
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
