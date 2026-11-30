import * as THREE from 'three';
import { ARM_SPEC, endEffectorPosition, fkError } from '../../math/roboticArmFK.js';
import { D2R } from './constants.js';

export function tagPart(mesh, name, category, jointIndex, isShell = false) {
  mesh.name = name;
  mesh.userData = { category, jointIndex, isShell };
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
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

/** The Three.js joint hierarchy mirroring ARM_SPEC, dressed with procedural parts until the GLB arrives. */
export function createArm(scene, mats) {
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

  const gripperRefs = { left: jawL, right: jawR, baseLeftZ: jawL.position.z, baseRightZ: jawR.position.z, dirL: -1, restInnerHalfGap: 0.034 };
  // jointIndex-aligned gear drives discovered in the GLB; empty while the procedural arm is shown.

  const setAngles = (angles) => {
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

  return { rootNode, jointNodes, glbGearDrives, proceduralParts, pickables, gripperRefs, setAngles, measure };
}
