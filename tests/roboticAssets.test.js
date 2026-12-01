import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { ARM_SPEC, START_ANGLES_DEG, STATION_DEFAULTS, endEffectorPosition, isPoseSafe } from '../src/math/roboticArmFK.js';
import { clampPlacement } from '../src/math/stationClamp.js';
import * as THREE from 'three';
import { ARM_THEMES, polishCopper } from '../src/routes/robotic/materials.js';
import { addSelectionGlow } from '../src/routes/robotic/inspector.js';
import { buildKinematicOverlays, YAW_MARKER_HEIGHT } from '../src/routes/robotic/overlays.js';
import { addSurfaceGrain } from '../src/three/surfaceGrain.js';

const FILES = ['public/models/robotic/robotic_arm.glb', 'public/models/robotic/workcell.glb'];
const read = (path) => {
  const data = readFileSync(path);
  const doc = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  const primitives = doc.meshes.flatMap((m) => m.primitives);
  return {
    doc,
    node: (name) => {
      const found = doc.nodes.find((n) => n.name === name);
      assert.ok(found, `${path} has no node ${name}`);
      return found;
    },
    drawCalls: primitives.length,
    triangles: primitives.reduce((sum, p) => sum + doc.accessors[p.indices].count / 3, 0),
  };
};
const near = (actual, expected, tolerance = 1e-6) =>
  expected.forEach((v, i) => assert.ok(Math.abs((actual?.[i] ?? 0) - v) <= tolerance, `${actual} != ${expected}`));

test('the models stay within their triangle, draw call and transfer budgets', () => {
  const [arm, workcell] = FILES.map(read);
  assert.ok(arm.triangles <= 250_000 && arm.drawCalls <= 35, `arm ${arm.triangles} tris, ${arm.drawCalls} draws`);
  assert.ok(workcell.triangles <= 60_000 && workcell.drawCalls <= 30, `workcell ${workcell.triangles}, ${workcell.drawCalls}`);
  assert.ok(FILES.reduce((sum, f) => sum + statSync(f).size, 0) <= 5_000_000);
});

test('the arm model matches ARM_SPEC and carries every drive the route reads', () => {
  const { doc, node } = read(FILES[0]);
  const parts = ['Part_J0_BaseYaw', 'Part_J1_Shoulder', 'Part_J2_Elbow', 'Part_J3_Wrist'];
  const pivot = [0, 0, 0];
  ARM_SPEC.joints.forEach((joint, i) => {
    joint.offset.forEach((v, k) => (pivot[k] += v));
    near(node(parts[i]).translation, pivot);
  });
  node('Part_BaseStatic');
  const drives = doc.nodes.filter((n) => n.extras?.drive_axis);
  assert.deepEqual(drives.map((n) => n.extras.drive_joint).filter((j) => j !== undefined).sort(), [0, 1, 2, 3]);
  assert.ok(node('Gear_J3_GripperPinion').extras.drive_gripper_radius > 0);
  // The jaws rest closed either side of the tool axis, L towards +Z.
  assert.ok(node('Gripper_L').translation[2] > 0 && node('Gripper_R').translation[2] < 0);
  assert.ok(doc.nodes.some((n) => n.name.endsWith('_Cover')));
  for (const theme of Object.values(ARM_THEMES)) {
    assert.deepEqual(doc.materials.map((m) => m.name).sort(), Object.keys(theme).sort());
  }
});

test('the workcell model places the stations and clamps where the route expects them', () => {
  const { node } = read(FILES[1]);
  node('Workcell_Root');
  for (const [id, grasp] of Object.entries(STATION_DEFAULTS)) {
    near(node(`Station_${id}`).translation, grasp);
    const clamp = clampPlacement(grasp[0], grasp[2]);
    const [, qy = 0, , qw = 1] = node(`Core_Station_${id}_Clamp_Pedestal`).rotation ?? [];
    assert.ok(Math.abs(2 * Math.atan2(qy, qw) - clamp.angle) <= 1e-4, `${id} fork angle`);
    near(node(`Core_Station_${id}_ClampScrew_Pedestal`).translation, [clamp.distance, 0, 0], 1e-5);
  }
});

test('the copper wiring patch still finds its places in the three.js standard shader', () => {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  polishCopper(material);
  const shader = { fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader);
  for (const line of ['diffuseColor.rgb = mix', 'roughnessFactor = mix', 'metalnessFactor = mix']) {
    assert.ok(shader.fragmentShader.includes(line), `missing: ${line}`);
  }
});

test('the selection glow patches the shader, keeps the copper patch and compiles per theme', () => {
  const keys = ['light', 'dark'].map((theme) => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true });
    polishCopper(material);
    addSelectionGlow(material, theme);
    const shader = { fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance += vec3'), `${theme}: no glow`);
    assert.ok(shader.fragmentShader.includes('metalnessFactor = mix'), `${theme}: copper lost`);
    return material.customProgramCacheKey();
  });
  // A shared key would let one theme reuse the other's program.
  assert.notEqual(keys[0], keys[1]);
});

test('surface grain patches standard shaders with analytic gradient instead of screen-space dFdx', () => {
  const material = new THREE.MeshStandardMaterial();
  addSurfaceGrain(material);
  const shader = {
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes('vGrainNMat = normalMatrix'));
  assert.ok(shader.fragmentShader.includes('grainNoiseGrad'));
  assert.ok(!shader.fragmentShader.includes('dFdx(grainHeight)'));
});

test('the base yaw point is drawn up its own axis and the chain stays in one plane', () => {
  const overlays = buildKinematicOverlays();
  const angles = [93, 33, 65, 82].map((d) => (d * Math.PI) / 180);
  overlays.updateKinematics(angles);
  const chain = overlays.overlay.children[0].geometry.attributes.position;
  const points = Array.from({ length: chain.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(chain, i));
  assert.deepEqual([points[1].x, points[1].z], [0, 0]);
  assert.ok(Math.abs(points[1].y - YAW_MARKER_HEIGHT) < 1e-6);
  // The pitch axes are the normal of the plane every point lies in.
  const normal = new THREE.Vector3(Math.sin(angles[0]), 0, Math.cos(angles[0]));
  for (const p of points) assert.ok(Math.abs(p.dot(normal)) < 1e-6, `${p.toArray()} is off the plane`);
  overlays.dispose();
});

test('the route opens in a safe pose with the gripper above the Pick station', () => {
  const stations = Object.entries(STATION_DEFAULTS).map(([id, pos]) => ({ id, pos }));
  assert.equal(isPoseSafe(START_ANGLES_DEG, { stations }).safe, true);
  const tcp = endEffectorPosition(START_ANGLES_DEG.map((d) => (d * Math.PI) / 180));
  const [x, y, z] = STATION_DEFAULTS.Pick;
  assert.ok(Math.hypot(tcp[0] - x, tcp[2] - z) < 0.03, `gripper at ${tcp}`);
  assert.ok(tcp[1] - y > 0.15 && tcp[1] - y < 0.35);
});
