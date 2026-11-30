import { getGhostMats } from './materials.js';

/** X-Ray ghost view and trajectory trail switches. Returns `applyXray` for newly loaded meshes. */
export function bindOverlayToggles({ root, rootNode, overlays }) {
  // X-Ray: ghost every arm mesh except the gripper (no depth write) and reveal the kinematic overlay.
  const xrayBtn = root.querySelector('#ra-vec-toggle');
  const applyXray = () => {
    const on = xrayBtn.classList.contains('on');
    overlays.overlay.visible = on;
    const ghost = getGhostMats();
    rootNode.traverse((m) => {
      if (!m.isMesh || m.userData.category === 'End-Effector') return;
      if (on) {
        m.userData.solidMat ??= m.material;
        m.material = m.userData.isShell ? ghost.shell : ghost.inner;
        m.renderOrder = 1;
      } else if (m.userData.solidMat) {
        m.material = m.userData.solidMat;
        m.renderOrder = 0;
        delete m.userData.solidMat;
      }
    });
  };
  applyXray();
  xrayBtn.addEventListener('click', () => {
    xrayBtn.classList.toggle('on');
    applyXray();
  });
  root.querySelector('#ra-traj-toggle').addEventListener('click', (e) => {
    const on = e.currentTarget.classList.toggle('on');
    overlays.trajLine.visible = on;
  });

  return applyXray;
}
