import * as THREE from 'three';
import { disposeObject } from '../../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../../core/assets.js';
import { DEG2RAD } from '../../math/spatialImagingMath.js';
import { CAL_CENTER_Y, CAL_DIST, SENSOR } from './constants.js';
import { createDroneMaterials, droneMaterialKey } from './droneMaterials.js';

// rad/s, shared by all rotors. A three-blade prop aliases at 60° per frame, so this stays below it down to 30 fps.
const ROTOR_SPEED = 28;

/** Unit volumetric frustum beam along -Z with smooth radial & distance fade-out. */
function createSensorFrustum(fovDeg, aspect) {
  const group = new THREE.Group();
  const hy = Math.tan((fovDeg * DEG2RAD) / 2);
  const hx = hy * aspect;
  const corners = [
    new THREE.Vector3(-hx, hy, -1),
    new THREE.Vector3(hx, hy, -1),
    new THREE.Vector3(hx, -hy, -1),
    new THREE.Vector3(-hx, -hy, -1),
  ];
  const rayPts = [];
  for (let i = 0; i < 4; i++) {
    rayPts.push(new THREE.Vector3(0, 0, 0), corners[i]);
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(rayPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.28 });
  // Drawn after the hologram's glass and edges (orders 11, 12): they would otherwise paint over the beam. The
  // beam still depth-tests, so buildings in front of it hide it.
  const rays = new THREE.LineSegments(lineGeo, lineMat);
  rays.renderOrder = 13;
  group.add(rays);

  const pyrPos = new Float32Array([
    0, 0, 0, corners[0].x, corners[0].y, -1, corners[1].x, corners[1].y, -1,
    0, 0, 0, corners[1].x, corners[1].y, -1, corners[2].x, corners[2].y, -1,
    0, 0, 0, corners[2].x, corners[2].y, -1, corners[3].x, corners[3].y, -1,
    0, 0, 0, corners[3].x, corners[3].y, -1, corners[0].x, corners[0].y, -1,
  ]);
  const pyrGeo = new THREE.BufferGeometry();
  pyrGeo.setAttribute('position', new THREE.BufferAttribute(pyrPos, 3));
  const pyrMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x38d6ff) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: /* glsl */ `
      varying float vT;
      varying vec2 vDir;
      void main() {
        vT = clamp(-position.z, 0.0, 1.0);
        vDir = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vT;
      varying vec2 vDir;
      void main() {
        // Multisampled edges can interpolate past 1; pow() of a negative is NaN, which bloom spreads
        float fade = pow(max(1.0 - vT, 0.0), 1.65);
        float angle = atan(vDir.y, vDir.x);
        float rays = 0.72 + 0.28 * sin(angle * 14.0);
        float core = mix(1.45, 0.85, vT);
        gl_FragColor = vec4(uColor * core, uOpacity * fade * rays);
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(pyrGeo, pyrMat);
  cone.renderOrder = 13;
  group.add(cone);
  return { group, lineMat, pyrMat };
}

/** Drone → gimbal (yaw, pitch) → sensor camera, with its model, rotors and frustum cone. */
export function createDroneRig(scene) {
  // Drone → gimbal (yaw, pitch) → sensor camera + volumetric frustum cone
  const drone = new THREE.Group();
  const yawNode = new THREE.Object3D();
  const pitchNode = new THREE.Object3D();
  drone.add(yawNode);
  yawNode.add(pitchNode);
  const sensor = new THREE.PerspectiveCamera(SENSOR.FOV, SENSOR.W / SENSOR.H, SENSOR.near, SENSOR.far);
  sensor.position.set(0, 0, -0.059);
  pitchNode.add(sensor);
  const frustum = createSensorFrustum(SENSOR.FOV, SENSOR.W / SENSOR.H);
  frustum.group.scale.setScalar(5.0);
  sensor.add(frustum.group);
  scene.add(drone);

  const { droneMats, rotorBlurGeo, textures } = createDroneMaterials();
  const glbRotors = [];
  let glbGimbalYaw = null;
  let glbGimbalPitch = null;

  // The whole airframe turns to the heading, so the nose points where W flies; the gimbal only pitches.
  const applyGimbal = (state) => {
    drone.rotation.y = state.yaw * DEG2RAD;
    pitchNode.rotation.x = state.pitch * DEG2RAD;
    if (glbGimbalPitch) glbGimbalPitch.rotation.x = pitchNode.rotation.x;
  };

  const syncGimbalNodes = () => {
    if (glbGimbalYaw) yawNode.position.copy(glbGimbalYaw.position);
    if (glbGimbalPitch) pitchNode.position.copy(glbGimbalPitch.position);
  };

  /** Drone position that puts the sensor CAL_DIST in front of the calibration board centre. */
  const calibrationPosition = () => ({
    x: 0,
    y: CAL_CENTER_Y - (yawNode.position.y + pitchNode.position.y),
    z: CAL_DIST - (yawNode.position.z + pitchNode.position.z + sensor.position.z),
  });

  const load = (loader, { root, isAlive, onLoaded }) =>
    loadGlbWithRetry(loader, '/models/spatial/drone.glb', { isAlive })
      .then((gltf) => {
        if (!isAlive()) { disposeObject(gltf.scene); return; }
        const rotorNodes = [];
        gltf.scene.traverse((c) => {
          if (!c.isMesh) return;
          const key = droneMaterialKey(c.name);
          c.material = droneMats[key];
          if (key === 'rotor') rotorNodes.push(c);
        });
        // Attach blur discs after traverse so traverse never overwrites their material
        for (const c of rotorNodes) {
          const disc = new THREE.Mesh(rotorBlurGeo, droneMats.blur);
          disc.position.y = 0.002;
          disc.renderOrder = 4;
          c.add(disc);
          const dir = /FL|RR/.test(c.name) ? 1 : -1;
          c.rotation.y = glbRotors.length * 0.78;
          glbRotors.push({ mesh: c, speed: dir * ROTOR_SPEED });
        }
        glbGimbalYaw = gltf.scene.getObjectByName('Gimbal_Yaw') || null;
        glbGimbalPitch = gltf.scene.getObjectByName('Gimbal_Pitch') || null;
        syncGimbalNodes();
        onLoaded();
        drone.add(gltf.scene);
      })
      .catch(() => {
        if (isAlive()) showAssetRetryBanner(root, 'drone.glb', () => load(loader, { root, isAlive, onLoaded }));
      });

  return {
    drone,
    sensor,
    frustum,
    materials: droneMats,
    applyGimbal,
    syncGimbalNodes,
    calibrationPosition,
    load,
    spinRotors(dt) {
      for (const r of glbRotors) r.mesh.rotation.y += dt * r.speed;
    },
    dispose() {
      textures.forEach((t) => t.dispose());
    },
  };
}
