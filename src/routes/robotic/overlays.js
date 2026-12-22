import * as THREE from 'three';
import { disposeObject } from '../../core/SceneManager.js';
import { ARM_SPEC, forwardKinematics } from '../../math/roboticArmFK.js';
import { TRAJ_MAX_PTS } from './constants.js';

/** Half length of the stub drawn along each pitch axis, long enough to show on both faces of the arm. */
const AXIS_REACH = 0.34;
/**
 * Height of the base yaw point: the opening in the turntable, from where the segment to the shoulder runs
 * along the middle of the column. Any point on a revolute axis locates the joint, so the drawing may choose
 * one; the kinematic frame itself stays at ARM_SPEC's offset.
 */
export const YAW_MARKER_HEIGHT = 0.29;

/**
 * The kinematic chain and the trail, in separate overlay scenes so `render` can:
 * - depth-test the trajectory trail against the whole world (including the arm);
 * - draw the kinematic chain with CAD-style two-pass depth: crisp where exposed in front of the arm,
 *   faint (50% ghost) where buried inside the arm, and completely hidden behind the table or stations.
 */
export function buildKinematicOverlays() {
  const overlayScene = new THREE.Scene();
  const trailScene = new THREE.Scene();
  const overlay = new THREE.Group();

  const overlayMats = [];
  const track = (mat) => {
    mat.userData.fullOpacity = mat.opacity;
    overlayMats.push(mat);
    return mat;
  };
  const lineMat = (color, opacity = 0.9) =>
    track(new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const meshMat = (color, opacity = 0.9) =>
    track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  // Fills the depth buffer without painting, so that only what stands in front of the chain hides it.
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

  // Color-coded kinematic skeleton chain: Base(0,0,0) -> J0 -> J1 -> J2 -> J3 -> P_FK (6 vertices)
  const skelPos = new Float32Array(6 * 3);
  const jointColors = [0xf59e0b, 0xa855f7, 0x34d399, 0xa3e635];
  const nodeHexes = [0x38bdf8, ...jointColors, 0x7ee787];
  const skelCol = new Float32Array(6 * 3);
  nodeHexes.forEach((hex, idx) => {
    const c = new THREE.Color(hex);
    skelCol[idx * 3] = c.r;
    skelCol[idx * 3 + 1] = c.g;
    skelCol[idx * 3 + 2] = c.b;
  });
  const skelGeo = new THREE.BufferGeometry();
  skelGeo.setAttribute('position', new THREE.BufferAttribute(skelPos, 3).setUsage(THREE.DynamicDrawUsage));
  skelGeo.setAttribute('color', new THREE.BufferAttribute(skelCol, 3));
  const skelLine = new THREE.Line(
    skelGeo,
    track(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false })),
  );
  skelLine.frustumCulled = false;
  skelLine.renderOrder = 10;
  overlay.add(skelLine);

  const nodeGeo = new THREE.SphereGeometry(0.026, 14, 14);
  const jointMarkers = ARM_SPEC.joints.map((_, i) => {
    const m = new THREE.Mesh(nodeGeo, meshMat(jointColors[i] ?? 0xa899fa, 0.95));
    m.renderOrder = 11;
    overlay.add(m);
    return m;
  });

  // Pitch axes of shoulder, elbow and wrist: one group per joint, placed on its frame.
  const axisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -AXIS_REACH), new THREE.Vector3(0, 0, AXIS_REACH)]);
  const capGeo = new THREE.SphereGeometry(0.011, 8, 8);
  const pitchAxes = [1, 2, 3].map((joint) => {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const material = meshMat(jointColors[joint], 0.8);
    const line = new THREE.Line(axisGeo, lineMat(jointColors[joint], 0.8));
    line.renderOrder = 10;
    group.add(line);
    for (const z of [-AXIS_REACH, AXIS_REACH]) {
      const cap = new THREE.Mesh(capGeo, material);
      cap.position.z = z;
      cap.renderOrder = 10;
      group.add(cap);
    }
    overlay.add(group);
    return { joint, group };
  });

  // Dynamic angular deflection arcs (θ0..θ3)
  const arcSegments = 24;
  const angleArcs = ARM_SPEC.joints.map((_, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((arcSegments + 1) * 3), 3));
    const l = new THREE.Line(g, lineMat(jointColors[i] ?? 0x826df6, 0.72));
    l.frustumCulled = false;
    l.renderOrder = 10;
    overlay.add(l);
    return l;
  });

  // Emerald End-Effector Triad + Gimbal Rings driven by T0n
  const triad = new THREE.Group();
  triad.matrixAutoUpdate = false;
  const makeAxis = (dir, color) => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), dir]);
    const l = new THREE.Line(g, lineMat(color, 0.95));
    l.renderOrder = 12;
    return l;
  };
  triad.add(
    makeAxis(new THREE.Vector3(0.22, 0, 0), 0xf87171),
    makeAxis(new THREE.Vector3(0, 0.22, 0), 0x7ee787),
    makeAxis(new THREE.Vector3(0, 0, 0.22), 0x6fd3ff),
  );
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.0035, 8, 36), meshMat(0x7ee787, 0.55));
    ring.rotation.set(...rot);
    ring.renderOrder = 11;
    triad.add(ring);
  }
  const eeCore = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 14), meshMat(0x7ee787, 1.0));
  eeCore.renderOrder = 12;
  triad.add(eeCore);
  overlay.add(triad);

  // Sweeping 3D trajectory arc trail (violet -> emerald vertex gradient)
  const trajPos = new Float32Array(TRAJ_MAX_PTS * 3);
  const trajCol = new Float32Array(TRAJ_MAX_PTS * 3);
  const cA = new THREE.Color(0x826df6);
  const cB = new THREE.Color(0x7ee787);
  for (let i = 0; i < TRAJ_MAX_PTS; i++) {
    const c = cA.clone().lerp(cB, i / (TRAJ_MAX_PTS - 1));
    trajCol[i * 3] = c.r;
    trajCol[i * 3 + 1] = c.g;
    trajCol[i * 3 + 2] = c.b;
  }
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPos, 3).setUsage(THREE.DynamicDrawUsage));
  trajGeo.setAttribute('color', new THREE.BufferAttribute(trajCol, 3));
  trajGeo.setDrawRange(0, 0);
  const trajLine = new THREE.Line(
    trajGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  trajLine.frustumCulled = false;
  trajLine.renderOrder = 10;

  overlayScene.add(overlay);
  trailScene.add(trajLine);

  const updateArc = (line, frame, axis, angleRad) => {
    const posAttr = line.geometry.attributes.position;
    const r = 0.22;
    for (let s = 0; s <= arcSegments; s++) {
      const a = (s / arcSegments) * angleRad;
      const v = axis === 'y'
        ? new THREE.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r)
        : new THREE.Vector3(-Math.sin(a) * r, Math.cos(a) * r, 0);
      v.applyMatrix4(frame);
      posAttr.setXYZ(s, v.x, v.y, v.z);
    }
    posAttr.needsUpdate = true;
    line.visible = Math.abs(angleRad) > 0.02;
  };

  return {
    overlay,
    trajLine,
    /**
     * Draws the route with true 3D depth separation:
     * 1) Full world scene + trajectory trail depth-tested against the entire scene (including the arm).
     * 2) Kinematic vectors in two passes when Cutaway is open:
     *    - Faint ghost pass (50% opacity) occluded only by table/stations (peeks softly through arm metal).
     *    - Crisp foreground pass (full opacity) occluded by the arm too (bright wherever exposed).
     */
    render(renderer, world, camera, armRoot) {
      renderer.render(world, camera);
      if (!overlay.visible && !trajLine.visible) return;
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;

      if (trajLine.visible) {
        renderer.render(trailScene, camera);
      }

      if (overlay.visible) {
        const { background } = world;
        // Pass 2a: depth of environment without arm -> subtle X-ray peek-through inside the arm.
        renderer.clearDepth();
        world.background = null;
        world.overrideMaterial = depthOnly;
        armRoot.visible = false;
        // Only solid parts may write depth: under the override, a Line2 turns into the 2 x 3 m quad of its
        // instance template at the origin, which would hide the chain like an invisible wall.
        const seeThrough = [];
        world.traverseVisible((o) => { if (o.material?.transparent) seeThrough.push(o); });
        for (const o of seeThrough) o.visible = false;
        renderer.render(world, camera);
        for (const o of seeThrough) o.visible = true;
        armRoot.visible = true;
        world.overrideMaterial = null;
        world.background = background;

        for (const m of overlayMats) m.opacity = m.userData.fullOpacity * 0.5;
        renderer.render(overlayScene, camera);

        // Pass 2b: add solid arm parts' depth back (skipping transparent ghost covers) -> crisp draw where exposed.
        const savedMats = [];
        armRoot.traverse((o) => {
          if (!o.isMesh || !o.visible || o.material?.transparent || o.material?.depthWrite === false) return;
          savedMats.push([o, o.material]);
          o.material = depthOnly;
        });
        const armScene = armRoot.parent;
        const hiddenSiblings = [];
        for (const child of armScene.children) {
          if (child !== armRoot && child.visible) {
            child.visible = false;
            hiddenSiblings.push(child);
          }
        }
        world.background = null;
        renderer.render(world, camera);
        world.background = background;
        for (const child of hiddenSiblings) child.visible = true;
        for (const [o, mat] of savedMats) o.material = mat;

        for (const m of overlayMats) m.opacity = m.userData.fullOpacity;
        renderer.render(overlayScene, camera);
      }

      renderer.shadowMap.autoUpdate = true;
      renderer.autoClear = true;
    },
    dispose() {
      disposeObject(overlayScene);
      disposeObject(trailScene);
      depthOnly.dispose();
    },
    updateKinematics(thetasRad) {
      const { T0n, frames } = forwardKinematics(thetasRad);
      skelPos.fill(0, 0, 3);
      pitchAxes.forEach(({ joint, group }) => {
        group.matrix.fromArray(frames[joint]);
        group.matrixWorldNeedsUpdate = true;
      });
      frames.forEach((f, i) => {
        const frame = new THREE.Matrix4().fromArray(f);
        // The yaw point slides up its own vertical axis; the pitch joints are drawn where their frames are.
        if (ARM_SPEC.joints[i].axis === 'y') frame.elements[13] = YAW_MARKER_HEIGHT;
        jointMarkers[i].position.setFromMatrixPosition(frame);
        jointMarkers[i].position.toArray(skelPos, (i + 1) * 3);
        updateArc(angleArcs[i], frame, ARM_SPEC.joints[i].axis, thetasRad[i]);
      });
      skelPos[15] = T0n[12]; skelPos[16] = T0n[13]; skelPos[17] = T0n[14];
      skelGeo.attributes.position.needsUpdate = true;
      triad.matrix.fromArray(T0n);
      triad.matrixWorldNeedsUpdate = true;
    },
    setTrajectory(flatPts) {
      const n = Math.min(TRAJ_MAX_PTS, Math.floor(flatPts.length / 3));
      trajPos.set(flatPts.subarray(0, n * 3));
      trajGeo.setDrawRange(0, n);
      trajGeo.attributes.position.needsUpdate = true;
    },
    pushTrailPoint(p) {
      const count = trajGeo.drawRange.count;
      if (count < TRAJ_MAX_PTS) {
        trajPos.set(p, count * 3);
        trajGeo.setDrawRange(0, count + 1);
      } else {
        trajPos.copyWithin(0, 3);
        trajPos.set(p, (TRAJ_MAX_PTS - 1) * 3);
      }
      trajGeo.attributes.position.needsUpdate = true;
    },
  };
}
