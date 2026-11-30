import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { droneMaterialKey } from '../src/routes/spatial/droneMaterials.js';

const glb = readFileSync(new URL('../public/models/spatial/drone.glb', import.meta.url));
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
const meshNodes = gltf.nodes.filter((n) => n.mesh !== undefined);

test('drone.glb keeps the rotor and gimbal contract', () => {
  const names = new Set(gltf.nodes.map((n) => n.name));
  for (const name of ['Drone_Root', 'Drone_Body', 'Rotor_FL', 'Rotor_FR', 'Rotor_RL', 'Rotor_RR', 'Gimbal_Yaw', 'Gimbal_Pitch']) {
    assert.ok(names.has(name), `missing node ${name}`);
  }
});

test('every drone mesh gets its intended material and has UVs', () => {
  const body = meshNodes.filter((n) => droneMaterialKey(n.name) === 'body').map((n) => n.name);
  assert.deepEqual(body, ['Drone_Body']);
  assert.equal(droneMaterialKey('Gimbal_Yaw'), 'frame');
  assert.equal(droneMaterialKey('Gimbal_Pitch'), 'gimbal');
  for (const node of meshNodes) {
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      assert.ok('TEXCOORD_0' in primitive.attributes, `${node.name} has no UVs`);
    }
  }
});
