/** Cutaway and trajectory trail switches. */
export function bindOverlayToggles({ root, arm, overlays }) {
  // Cutaway: take the covers off, draw the kinematic chain over the open arm and say what the inside is.
  const cutawayBtn = root.querySelector('#ra-cutaway-toggle');
  const note = root.querySelector('#ra-cutaway-note');
  const applyCutaway = () => {
    const open = cutawayBtn.classList.contains('on');
    arm.setCoversOpen(open);
    overlays.overlay.visible = open;
    note.hidden = !open;
    cutawayBtn.setAttribute('aria-pressed', String(open));
  };
  applyCutaway();
  cutawayBtn.addEventListener('click', () => {
    cutawayBtn.classList.toggle('on');
    applyCutaway();
  });
  root.querySelector('#ra-traj-toggle').addEventListener('click', (e) => {
    const on = e.currentTarget.classList.toggle('on');
    overlays.trajLine.visible = on;
  });
}
