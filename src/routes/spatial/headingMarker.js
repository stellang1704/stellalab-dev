import * as THREE from 'three';

/**
 * In-scene flight cue for a drone that is only about 1 m wide: an arrow ahead of the nose, a drop
 * line to the surface below and a ring where it lands. The depth sensor must exclude it.
 */
export function createHeadingMarker(scene) {
  // Depth tested like the drone itself: buildings hide it, so it never appears to float in front of them.
  const style = { transparent: true, depthWrite: false, fog: false, toneMapped: false };
  const fill = new THREE.MeshBasicMaterial({ ...style, opacity: 0.9, side: THREE.DoubleSide });
  const stroke = new THREE.LineBasicMaterial({ ...style, opacity: 0.6 });

  // A flat chevron one unit long, tip toward −Z (the drone's forward).
  const outline = new THREE.Shape([[0, 1], [0.55, 0], [0, 0.28], [-0.55, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(outline).rotateX(-Math.PI / 2), fill);
  const drop = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
    stroke,
  );
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2), fill);

  const up = new THREE.Vector3(0, 1, 0);
  const slope = new THREE.Vector3();

  const object = new THREE.Group();
  object.visible = false;
  for (const part of [arrow, drop, ring]) {
    part.renderOrder = 20;
    object.add(part);
  }
  scene.add(object);

  return {
    object,
    /**
     * `surface` is the height of whatever lies under the drone and `normal` that surface's direction;
     * sizes follow the viewing distance.
     */
    update(position, heading, camera, surface, normal) {
      object.position.copy(position);
      object.rotation.y = heading;
      const size = THREE.MathUtils.clamp(camera.position.distanceTo(position) * 0.032, 0.7, 3.6);
      arrow.scale.setScalar(size);
      arrow.position.z = -(1 + size * 0.35);
      const height = Math.max(0, position.y - surface);
      drop.scale.y = height;
      // Laid flat on the surface and lifted a little, so a pitched roof does not cut it in half.
      slope.copy(normal).applyAxisAngle(up, -heading);
      ring.quaternion.setFromUnitVectors(up, slope);
      ring.position.set(0, -height, 0).addScaledVector(slope, 0.12);
      ring.scale.setScalar(size * 0.45);
    },
    setColor(hex) {
      fill.color.setHex(hex);
      stroke.color.setHex(hex);
    },
  };
}
