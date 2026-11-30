import { disposeObject } from '../../core/SceneManager.js';
import { loadGlbWithRetry, showAssetRetryBanner } from '../../core/assets.js';
import { ARM_SPEC } from '../../math/roboticArmFK.js';
import { tagPart } from './arm.js';

const GLB_GEAR_DRIVES = {
  Gear_J0_Drive: { axis: 'y', ratio: -2.0 },
  Gear_J0_Pinion: { axis: 'x', ratio: 3.33 },
  Gear_J1_Harmonic: { axis: 'z', ratio: 2.0 },
  Gear_J1_Idler: { axis: 'z', ratio: -2.91 },
  Gear_J2_Harmonic: { axis: 'z', ratio: 2.0 },
  Gear_J2_WristDrive: { axis: 'y', ratio: -2.55 },
  Gear_J3_WristGear: { axis: 'z', ratio: 2.0 },
};

const DEFAULT_ARM_GLB = '/models/robotic/robotic_arm.glb';

const DEFAULT_WORKCELL_GLB = '/models/robotic/workcell.glb';

// A global override (empty string disables loading) wins over the shipped file.
function modelUrl(globalName, fallbackUrl) {
  if (typeof window !== 'undefined' && window[globalName] !== undefined) return window[globalName];
  return import.meta.env?.DEV ? `${fallbackUrl}?t=${Date.now()}` : fallbackUrl;
}

function resolveGlbMaterial(name, mats) {
  if (name.startsWith('Shell_')) return mats.shell;
  if (name.startsWith('Gear_')) return mats.gear;
  if (/Coil|Motor/i.test(name)) return mats.copper;
  if (/Cable|Rubber/i.test(name)) return mats.rubber;
  return mats.chrome;
}

/**
 * Blender .glb attachment hook: maps Part_BaseStatic & Part_J0..J3
 * onto the ARM_SPEC kinematic nodes, classifies Shell/Gear/Core/Gripper parts,
 * and hides the procedural placeholder once loaded.
 */
function attachOptionalGlb(url, { root, rootNode, jointNodes, glbGearDrives, proceduralParts, gripperRefs, isAlive, loader, onLoaded }, mats, pickables) {
  if (!url) return Promise.resolve();
  const showProcedural = (visible) => proceduralParts.forEach((p) => (p.visible = visible));
  showProcedural(false);
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        const partNames = ['Part_BaseStatic', 'Part_J0_BaseYaw', 'Part_J1_Shoulder', 'Part_J2_Elbow', 'Part_J3_Wrist'];
        let attached = 0;
        const newPickables = [];
        const newGears = [];
        partNames.forEach((pName, idx) => {
          const part = gltf.scene.getObjectByName(pName);
          const target = idx === 0 ? rootNode : jointNodes[idx - 1];
          if (!part || !target) return;
          part.position.set(0, 0, 0);
          part.rotation.set(0, 0, 0);
          part.traverse((child) => {
            if (!child.isMesh) return;
            const isShell = child.name.startsWith('Shell_');
            const isGear = child.name.startsWith('Gear_');
            child.material = resolveGlbMaterial(child.name, mats);
            child.castShadow = true;
            child.receiveShadow = true;
            const category = isShell ? 'Shell' : isGear ? 'Gear' : child.name.startsWith('Gripper_') ? 'End-Effector' : 'Core';
            tagPart(child, child.name, category, Math.max(0, idx - 1), isShell);
            newPickables.push(child);
            if (isGear && idx > 0) {
              const jIdx = idx - 1;
              const fallbackAxis = ARM_SPEC.joints[jIdx].axis;
              const spec = GLB_GEAR_DRIVES[child.name] || { axis: fallbackAxis, ratio: fallbackAxis === 'y' ? -2.0 : 2.0 };
              newGears.push({ mesh: child, jointIndex: jIdx, axis: spec.axis, ratio: spec.ratio });
            }
            if (child.name === 'Gripper_L') gripperRefs.left = child;
            if (child.name === 'Gripper_R') gripperRefs.right = child;
          });
          target.add(part);
          attached++;
        });
        showProcedural(attached === 0);
        if (attached > 0) {
          glbGearDrives.length = 0;
          glbGearDrives.push(...newGears);
          pickables.length = 0;
          pickables.push(...newPickables);
          if (gripperRefs.left && gripperRefs.right) {
            gripperRefs.baseLeftZ = gripperRefs.left.position.z;
            gripperRefs.baseRightZ = gripperRefs.right.position.z;
            gripperRefs.left.geometry.computeBoundingBox();
            gripperRefs.right.geometry.computeBoundingBox();
            const bL = gripperRefs.left.geometry.boundingBox;
            const bR = gripperRefs.right.geometry.boundingBox;
            const cL = (bL.min.z + bL.max.z) * 0.5 + gripperRefs.baseLeftZ;
            const cR = (bR.min.z + bR.max.z) * 0.5 + gripperRefs.baseRightZ;
            const dirL = cL <= cR ? -1 : 1;
            const innerGap = dirL < 0
              ? (bR.min.z + gripperRefs.baseRightZ) - (bL.max.z + gripperRefs.baseLeftZ)
              : (bL.min.z + gripperRefs.baseLeftZ) - (bR.max.z + gripperRefs.baseRightZ);
            gripperRefs.dirL = dirL;
            gripperRefs.restInnerHalfGap = Math.max(0.0, innerGap * 0.5);
          }
          onLoaded?.();
        }
      })
      .catch(() => {
        if (!isAlive()) return;
        showProcedural(true);
        showAssetRetryBanner(root, 'robotic_arm.glb', runLoad);
      });
  return runLoad();
}

function attachOptionalWorkcell(url, { root, scene, proceduralWorkcell, isAlive, loader, onWorkcellLoaded }, mats) {
  if (!url) return Promise.resolve();
  proceduralWorkcell.visible = false;
  const runLoad = () =>
    loadGlbWithRetry(loader, url, { isAlive })
      .then((gltf) => {
        if (!isAlive()) {
          disposeObject(gltf.scene);
          return;
        }
        const wc = gltf.scene.getObjectByName('Workcell_Root') || gltf.scene;
        wc.traverse((child) => {
          if (!child.isMesh) return;
          if (/Holes/i.test(child.name)) {
            child.material = mats.hole;
            child.position.y += 0.0002;
          } else if (/Ruler/i.test(child.name)) {
            child.material = mats.ruler;
            child.position.y += 0.0004;
          } else if (child.name.startsWith('Table_')) {
            child.material = mats.table;
          } else if (/Optics/i.test(child.name)) {
            child.material = mats.copper;
          } else if (/Target|Reticle|Sensor/i.test(child.name)) {
            child.material = mats.gear;
          } else {
            child.material = mats.chrome;
          }
          child.castShadow = !/Holes|Ruler/i.test(child.name);
          child.receiveShadow = true;
        });
        proceduralWorkcell.visible = false;
        scene.add(wc);
        onWorkcellLoaded?.(wc);
      })
      .catch(() => {
        if (!isAlive()) return;
        proceduralWorkcell.visible = true;
        showAssetRetryBanner(root, 'workcell.glb', runLoad);
      });
  return runLoad();
}

/** Loads the arm and workcell GLBs in parallel; each keeps its procedural fallback on failure. */
export function loadRobotModels({ root, scene, arm, proceduralWorkcell, mats, loader, isAlive, onArmLoaded, onWorkcellLoaded }) {
  return Promise.all([
    attachOptionalGlb(modelUrl('__STELLALAB_ROBOTIC_GLB__', DEFAULT_ARM_GLB), { root, ...arm, isAlive, loader, onLoaded: onArmLoaded }, mats, arm.pickables),
    attachOptionalWorkcell(modelUrl('__STELLALAB_WORKCELL_GLB__', DEFAULT_WORKCELL_GLB), { root, scene, proceduralWorkcell, isAlive, loader, onWorkcellLoaded }, mats),
  ]);
}
