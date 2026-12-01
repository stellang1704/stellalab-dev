import { disposeObject } from '../../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../../core/assets.js';
import { addSurfaceGrain } from '../../three/surfaceGrain.js';
import { polishCopper } from './materials.js';

const DEFAULT_ARM_GLB = '/models/robotic/robotic_arm.glb';

const DEFAULT_WORKCELL_GLB = '/models/robotic/workcell.glb';

const PART_NAMES = ['Part_BaseStatic', 'Part_J0_BaseYaw', 'Part_J1_Shoulder', 'Part_J2_Elbow', 'Part_J3_Wrist'];

// A global override (empty string disables loading) wins over the shipped file.
function modelUrl(globalName, fallbackUrl) {
  if (typeof window !== 'undefined' && window[globalName] !== undefined) return window[globalName];
  return import.meta.env?.DEV ? `${fallbackUrl}?t=${Date.now()}` : fallbackUrl;
}

function required(root, name) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`Model is missing the node ${name}`);
  return node;
}

/** Moves the arm model's five parts onto the ARM_SPEC joint nodes and reads its drive extras. */
function adoptArm(model, arm, mats) {
  const parts = PART_NAMES.map((name) => required(model, name));
  const jaws = { left: required(model, 'Gripper_L'), right: required(model, 'Gripper_R') };
  const gripper = { ...jaws, leftZ: jaws.left.position.z, rightZ: jaws.right.position.z, pinion: null, radius: 1 };
  const pickables = [];
  const gears = [];
  parts.forEach((part, link) => {
    part.position.set(0, 0, 0);
    part.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const { drive_axis: axis, drive_joint: joint, drive_ratio: ratio, drive_gripper_radius: radius } = mesh.userData;
      if (radius) Object.assign(gripper, { pinion: mesh, radius });
      else if (axis) gears.push({ mesh, joint, axis: axis.at(-1), ratio: axis.startsWith('-') ? -ratio : ratio });
      Object.assign(mesh.userData, { link, cover: mesh.name.endsWith('_Cover') });
      // Meshes share materials: patch each one once.
      if (!mats.arm.has(mesh.material)) {
        if (mesh.material.name === 'M_Fixed') polishCopper(mesh.material);
        addSurfaceGrain(mesh.material);
        mats.arm.add(mesh.material);
      }
      pickables.push(mesh);
    });
    (link === 0 ? arm.rootNode : arm.jointNodes[link - 1]).add(part);
  });
  arm.useModel({ pickables, gears, gripper });
}

function attachArm(url, { root, arm, mats, isAlive, loader, onLoaded }) {
  if (!url) return Promise.resolve();
  const showProcedural = (visible) => arm.proceduralParts.forEach((p) => (p.visible = visible));
  showProcedural(false);
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        adoptArm(gltf.scene, arm, mats);
        // A retry succeeds while the fallback is showing.
        showProcedural(false);
        onLoaded?.();
      })
      .catch((error) => {
        if (!isAlive()) return;
        console.warn(error);
        showProcedural(true);
        showAssetRetryBanner(root, 'robotic_arm.glb', runLoad);
      });
  return runLoad();
}

function attachWorkcell(url, { root, scene, proceduralWorkcell, mats, anisotropy, isAlive, loader, onWorkcellLoaded }) {
  if (!url) return Promise.resolve();
  proceduralWorkcell.visible = false;
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        const workcell = required(gltf.scene, 'Workcell_Root');
        const patched = new Set(); // meshes share materials
        workcell.traverse((mesh) => {
          if (!mesh.isMesh) return;
          const { map, normalMap } = mesh.material;
          // The tapped holes and the ruler are read at grazing angles.
          for (const texture of [map, normalMap]) if (texture) texture.anisotropy = anisotropy;
          if (map) mats.breadboard.add(mesh.material);
          // Turned steel is the brightest thing on the table; the dim studio would otherwise swallow it.
          if (!patched.has(mesh.material)) {
            patched.add(mesh.material);
            if (mesh.material.name === 'M_WC_Steel') mesh.material.color.multiplyScalar(1.45);
            // Subtle bead-blast micro-grain on machined metal and the anodized tabletop/ruler; glass stays smooth.
            if (/^M_WC_(Steel|Black|Brass|Frame)$/.test(mesh.material.name)) {
              addSurfaceGrain(mesh.material);
            } else if (/^M_WC_(Top|Ruler)$/.test(mesh.material.name)) {
              if (normalMap) mesh.material.normalScale.set(0.55, 0.55);
              addSurfaceGrain(mesh.material, { bump: 0.022, fineScale: 1650, brush: 0.015, brushScale: 800 });
            }
          }
          mesh.castShadow = !map;
          mesh.receiveShadow = true;
        });
        proceduralWorkcell.visible = false;
        scene.add(workcell);
        onWorkcellLoaded?.(workcell);
      })
      .catch((error) => {
        if (!isAlive()) return;
        console.warn(error);
        proceduralWorkcell.visible = true;
        showAssetRetryBanner(root, 'workcell.glb', runLoad);
      });
  return runLoad();
}

/** Loads the arm and workcell GLBs in parallel; each keeps its procedural fallback on failure. */
export function loadRobotModels({ root, scene, arm, proceduralWorkcell, mats, anisotropy, loader, isAlive, onArmLoaded, onWorkcellLoaded }) {
  return Promise.all([
    attachArm(modelUrl('__STELLALAB_ROBOTIC_GLB__', DEFAULT_ARM_GLB), { root, arm, mats, isAlive, loader, onLoaded: onArmLoaded }),
    attachWorkcell(modelUrl('__STELLALAB_WORKCELL_GLB__', DEFAULT_WORKCELL_GLB), { root, scene, proceduralWorkcell, mats, anisotropy, isAlive, loader, onWorkcellLoaded }),
  ]);
}
