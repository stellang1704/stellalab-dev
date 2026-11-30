import * as THREE from 'three';
import { CAL_CENTER_Y, CAL_DIST, LAYER_CAL } from './constants.js';

/** External CAD-style callout sprite placed above the calibration board so point clouds never obscure it. */
function makeCalibrationCalloutSprite() {
  const w = 512;
  const h = 72;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const draw = (distance, tiltDeg) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(12, 18, 30, 0.9)';
    g.beginPath();
    if (typeof g.roundRect === 'function') {
      g.roundRect(4, 4, w - 8, h - 8, 12);
    } else {
      g.rect(4, 4, w - 8, h - 8);
    }
    g.fill();
    g.strokeStyle = 'rgba(56, 214, 255, 0.72)';
    g.lineWidth = 2;
    g.stroke();

    g.fillStyle = '#e2e8f0';
    g.font = '600 20px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`TARGET 4.0 × 3.0 m  ·  ${distance.toFixed(1)} m  ·  ${tiltDeg}°`, w / 2, h / 2);
    tex.needsUpdate = true;
  };
  draw(CAL_DIST, 0);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.55, 0.36, 1);
  return { sprite, tex, draw };
}

/** The 4.0 × 3.0 m calibration board with its stand, dimension bar and callout. */
export function createCalibrationTarget(scene) {
  const calPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 3),
    // Unlit: a lit board turned grey whenever its tilt faced away from the key light
    new THREE.MeshBasicMaterial({
      color: 0x111a2e,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    }),
  );
  const calBorder = new THREE.LineSegments(
    new THREE.EdgesGeometry(calPlane.geometry),
    new THREE.LineBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.85 }),
  );
  const calStand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 });
  const legGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.35, 10);
  const footGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.02, 16);
  for (const sx of [-1.55, 1.55]) {
    const leg = new THREE.Mesh(legGeo, standMat);
    leg.position.set(sx, -1.675, 0);
    const foot = new THREE.Mesh(footGeo, standMat);
    foot.position.set(sx, -1.84, 0);
    calStand.add(leg, foot);
  }
  // External CAD dimension bar + pill callout above the board (billboarded in real 3D depth)
  const dimPts = [
    new THREE.Vector3(-2, 1.62, 0), new THREE.Vector3(2, 1.62, 0),
    new THREE.Vector3(-2, 1.54, 0), new THREE.Vector3(-2, 1.7, 0),
    new THREE.Vector3(2, 1.54, 0), new THREE.Vector3(2, 1.7, 0),
    new THREE.Vector3(0, 1.62, 0), new THREE.Vector3(0, 1.82, 0),
  ];
  const dimLine = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(dimPts),
    new THREE.LineBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.78 }),
  );
  const { sprite: calCallout, tex: calloutTex, draw: setLabel } = makeCalibrationCalloutSprite();
  calCallout.position.set(0, 2.02, 0);
  calStand.add(dimLine, calCallout);
  calPlane.add(calBorder, calStand);
  calPlane.layers.set(LAYER_CAL);
  calPlane.layers.enable(0);
  calPlane.position.set(0, CAL_CENTER_Y, 0);
  scene.add(calPlane);
  return { calPlane, calBorder, calStand, calloutTex, setLabel };
}
