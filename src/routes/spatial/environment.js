import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createFloorGrid } from '../../three/floorGrid.js';

/** Scene background, studio environment map, lights and floor grid. */
export function createEnvironment(renderer) {
  // ── scene ──
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  scene.fog = new THREE.FogExp2(0x0b0d12, 0.012);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  pmrem.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.0;

  const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x20180f, 1.2);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(34, 44, 28);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -44;
  key.shadow.camera.right = 44;
  key.shadow.camera.top = 44;
  key.shadow.camera.bottom = -44;
  key.shadow.camera.near = 4;
  key.shadow.camera.far = 120;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  // Fully opaque past the ±35.7 m diorama corners (~50.5 m radius).
  const floorGrid = createFloorGrid({
  size: 180, minorStep: 2, majorStep: 8, fadeFrom: 50, fadeTo: 86, minorColor: 0x263147, majorColor: 0x41537a, opacity: 0.65,
  });
  scene.add(floorGrid);
  return { scene, envRT, hemi, key, floorGrid };
}
