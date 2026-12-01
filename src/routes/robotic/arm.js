import * as THREE from 'three';
import { ARM_SPEC, endEffectorPosition, fkError, GRIP_HALF_GAP } from '../../math/roboticArmFK.js';
import { D2R } from './constants.js';

const UP = new THREE.Vector3(0, 1, 0);
const JAW_THICKNESS = 0.022;

/** `link` is 0 for the base and i + 1 for the body moved by joint i; covers come off in the cutaway view. */
function part(geometry, material, name, link, cover = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.userData = { link, cover };
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Simplified joint and link for one node: gear and shaft inside, housing and link shell as covers. */
function buildProceduralLink(joint, index, next, mats) {
  const group = new THREE.Group();
  const link = index + 1;
  const r = 0.165 - index * 0.022;
  const isYaw = joint.axis === 'y';
  const across = (mesh) => {
    if (!isYaw) mesh.rotation.x = Math.PI / 2;
    return mesh;
  };

  const gear = across(part(new THREE.CylinderGeometry(r * 0.92, r * 0.92, isYaw ? 0.09 : 0.15, 24), mats.gear, 'Drive gear', link));
  const coil = across(part(new THREE.CylinderGeometry(r * 0.48, r * 0.48, isYaw ? 0.11 : 0.17, 20), mats.copper, 'Motor', link));
  const housing = across(part(
    isYaw ? new THREE.CylinderGeometry(r * 1.45, r * 1.55, 0.18, 32) : new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.24, 32),
    mats.shell, 'Joint housing', link, true,
  ));

  const length = next.length();
  const along = (mesh) => {
    mesh.quaternion.setFromUnitVectors(UP, next.clone().normalize());
    mesh.position.copy(next).multiplyScalar(0.5);
    return mesh;
  };
  const shaft = along(part(new THREE.CylinderGeometry(r * 0.24, r * 0.24, length * 0.88, 16), mats.chrome, 'Drive shaft', link));
  const shell = along(part(new THREE.BoxGeometry(r * 1.35, length * 0.86, r * 1.35), mats.shell, 'Link shell', link, true));

  group.add(gear, coil, housing, shaft, shell);
  return { group, gear, meshes: [gear, coil, housing, shaft, shell] };
}

/** The Three.js joint hierarchy mirroring ARM_SPEC, dressed with simple parts that show only if the GLB fails. */
export function createArm(scene, mats) {
  const pickables = [];
  const gears = []; // { mesh, joint, axis, ratio }: pinions that turn with a joint
  const proceduralParts = [];
  const jointNodes = [];
  const rootNode = new THREE.Object3D();
  scene.add(rootNode);

  const addFallback = (node, group, meshes) => {
    node.add(group);
    proceduralParts.push(group);
    pickables.push(...meshes);
  };

  const base = new THREE.Group();
  const baseShell = part(new THREE.CylinderGeometry(0.34, 0.4, 0.2, 40), mats.shell, 'Base housing', 0, true);
  baseShell.position.y = 0.1;
  const baseBearing = part(new THREE.TorusGeometry(0.27, 0.035, 12, 32), mats.chrome, 'Base bearing', 0);
  baseBearing.rotation.x = Math.PI / 2;
  baseBearing.position.y = 0.17;
  base.add(baseShell, baseBearing);
  addFallback(rootNode, base, [baseShell, baseBearing]);

  let parent = rootNode;
  ARM_SPEC.joints.forEach((joint, i) => {
    const node = new THREE.Object3D();
    node.position.set(...joint.offset);
    node.name = joint.id;
    parent.add(node);
    jointNodes.push(node);
    const following = ARM_SPEC.joints[i + 1];
    // The last link stops short of the tool point, where the jaws are.
    const next = new THREE.Vector3(...(following?.offset ?? ARM_SPEC.endEffectorOffset)).multiplyScalar(following ? 1 : 0.7);
    const { group, gear, meshes } = buildProceduralLink(joint, i, next, mats);
    addFallback(node, group, meshes);
    gears.push({ mesh: gear, joint: i, axis: 'y', ratio: joint.axis === 'y' ? -2 : 2 });
    parent = node;
  });

  const endEffector = new THREE.Object3D();
  endEffector.position.set(...ARM_SPEC.endEffectorOffset);
  endEffector.name = 'End-effector';
  parent.add(endEffector);

  // Jaw tips reach 20 mm past the tool point, like the model's.
  const jawGeometry = new THREE.BoxGeometry(0.046, 0.12, JAW_THICKNESS);
  const jaws = new THREE.Group();
  const [left, right] = [1, -1].map((side) => {
    const jaw = part(jawGeometry, mats.chrome, 'Gripper jaw', 4);
    jaw.position.set(0, -0.04, side * (GRIP_HALF_GAP.rest + JAW_THICKNESS / 2));
    jaws.add(jaw);
    return jaw;
  });
  addFallback(endEffector, jaws, [left, right]);

  let gripper = { left, right, leftZ: left.position.z, rightZ: right.position.z, pinion: null, radius: 1 };
  let halfGap = GRIP_HALF_GAP.rest;
  let coversOpen = false;

  /** Moves both jaws to an inner half gap (m); the model's pinion rolls on their racks. */
  const setGripper = (value) => {
    halfGap = value;
    const travel = value - GRIP_HALF_GAP.rest;
    gripper.left.position.z = gripper.leftZ + travel;
    gripper.right.position.z = gripper.rightZ - travel;
    if (gripper.pinion) gripper.pinion.rotation.y = travel / gripper.radius;
  };

  const ghosts = []; // stand-ins for the removed shells, so that the open arm keeps its shape

  const setCoversOpen = (open) => {
    coversOpen = open;
    for (const mesh of pickables) if (mesh.userData.cover) mesh.visible = !open;
    for (const ghost of ghosts) ghost.visible = open;
  };

  /** Hands the joints over to a loaded model's meshes, pinions and jaws. */
  const useModel = (model) => {
    pickables.splice(0, pickables.length, ...model.pickables);
    gears.splice(0, gears.length, ...model.gears);
    gripper = model.gripper;
    for (const mesh of pickables) {
      // Only the shells: ghosting caps and screws as well would bury the inside in lines.
      if (mesh.userData.cover && mesh.name.startsWith('Shell_')) ghosts.push(mats.ghosts.wrap(mesh));
    }
    setCoversOpen(coversOpen);
    setGripper(halfGap);
  };

  const setAngles = (angles) => {
    jointNodes.forEach((node, i) => {
      node.rotation.set(0, 0, 0);
      node.rotation[ARM_SPEC.joints[i].axis] = angles[i] * D2R;
    });
    for (const g of gears) g.mesh.rotation[g.axis] = angles[g.joint] * g.ratio * D2R;
    rootNode.updateMatrixWorld(true);
  };

  const measure = (degArr) => {
    const rad = degArr.map((d) => d * D2R);
    const pFK = endEffectorPosition(rad);
    const pThree = new THREE.Vector3().setFromMatrixPosition(endEffector.matrixWorld).toArray();
    return { pFK, pThree, e: fkError(pFK, pThree), rad };
  };

  return { rootNode, jointNodes, proceduralParts, pickables, useModel, setAngles, setGripper, setCoversOpen, measure };
}
