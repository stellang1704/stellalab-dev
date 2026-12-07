import { getTheme } from '../../core/theme.js';
import { computeJointTelemetry, NOMINAL_PAYLOAD_N } from '../../math/roboticArmFK.js';
import { setHudCollapsed } from '../../core/hudShell.js';
import { D2R, LINK_NAMES } from './constants.js';

const PAYLOAD_KG = (NOMINAL_PAYLOAD_N / 9.81).toFixed(1);

/** Colour of the glow (linear). */
const GLOW = [0.23, 0.12, 0.95];

/**
 * Per theme: `tint` shades the surface under the glow, `fill` is how much of the glow reaches faces seen
 * head on. Silver is shaded towards violet or it would swallow the glow; graphite needs more fill.
 */
const HIGHLIGHT = {
  light: { tint: [1, 1, 1], fill: 0.12 },
  dark: { tint: [0.55, 0.5, 0.75], fill: 0.04 },
};

/** Makes a material glow violet towards the edges of what it covers, so the selected link keeps its metal. */
export function addSelectionGlow(material, theme) {
  const { tint, fill } = HIGHLIGHT[theme];
  // Each theme compiles its own program, on top of whatever patch the material already carries.
  const key = `selected-${theme}|${material.customProgramCacheKey()}`;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float facing = saturate(dot(normalize(vViewPosition), normal));
      diffuseColor.rgb *= vec3(${tint.join(', ')});
      totalEmissiveRadiance += vec3(${GLOW.join(', ')}) * (${fill} + 2.2 * pow(1.0 - facing, 2.0));`);
  };
  material.customProgramCacheKey = () => key;
}

/** Click-to-inspect: tints the whole link under the pointer and shows the telemetry of the joint that moves it. */
export function createInspector({ root, angles, arm }) {
  let link = null;
  let tinted = []; // { mesh, material } to restore
  const tints = new Map(); // source material -> highlighted clone

  const clearHighlight = () => {
    for (const { mesh, material } of tinted) mesh.material = material;
    for (const clone of tints.values()) clone.dispose();
    tinted = [];
    tints.clear();
  };

  const highlight = () => {
    for (const mesh of arm.pickables) {
      if (mesh.userData.link !== link) continue;
      const material = mesh.material;
      if (!tints.has(material)) {
        const clone = material.clone();
        // Cloning drops shader patches, which would turn the highlighted wiring dull.
        clone.onBeforeCompile = material.onBeforeCompile;
        clone.customProgramCacheKey = material.customProgramCacheKey;
        addSelectionGlow(clone, getTheme());
        tints.set(material, clone);
      }
      tinted.push({ mesh, material });
      mesh.material = tints.get(material);
    }
  };

  const showHud = () => {
    const tel = computeJointTelemetry(angles.map((d) => d * D2R));
    // Joint i moves link i + 1. The base is fixed, and carries the yaw joint at its top.
    const jt = tel.joints[Math.max(0, link - 1)];
    const range = Math.max(...jt.limitsDeg.map(Math.abs));
    const joint = jt.name.replace(/ \(.*/, '');
    // Every row has to fit one line in the panel: short labels, no explanations inside the values.
    const rows = [
      ['Link', link === 0 ? `${LINK_NAMES[link]} (fixed)` : LINK_NAMES[link]],
      [link === 0 ? 'Carries' : 'Moved by', `${joint} joint`],
      ['Joint angle', `${jt.angleDeg.toFixed(0)}&deg; <span class="muted">of &plusmn;${range}&deg;</span>`],
      // A vertical axis has no single position along its height.
      jt.axis === 'y'
        ? ['Joint axis', 'vertical, X 0 Z 0']
        : ['Joint position', `${jt.position.map((v) => v.toFixed(3)).join(', ')} m`],
      ['Gripper offset', `${jt.leverArm.toFixed(3)} m`],
      ['Static moment', jt.axis === 'y'
        ? '0 N&middot;m'
        : `${jt.staticTorqueNm.toFixed(1)} N&middot;m <span class="muted">${(jt.loadRatio * 100).toFixed(0)}%</span>`],
    ];
    root.querySelector('#ra-hud').innerHTML = rows.map(([name, value]) => `<tr><td>${name}</td><td>${value}</td></tr>`).join('') +
      `<tr><td colspan="2" class="muted">Offset is horizontal, joint to gripper. Moment assumes ${PAYLOAD_KG} kg at the gripper, ignores the arm&rsquo;s own weight and is shown with its share of the maximum (arm stretched out); a vertical axis carries none.</td></tr>`;
  };

  /** Scrolls the panel, and nothing else, just far enough to show the table after a pick. */
  const reveal = () => {
    const table = root.querySelector('#ra-hud');
    let panel = table.parentElement;
    while (panel && !/auto|scroll/.test(getComputedStyle(panel).overflowY)) panel = panel.parentElement;
    if (!panel) return;
    const inside = table.getBoundingClientRect();
    const view = panel.getBoundingClientRect();
    const margin = 12;
    // Down until the bottom shows, but never past the top of the table; up if it is above the view.
    const top = inside.bottom + margin > view.bottom
      ? Math.min(inside.bottom + margin - view.bottom, inside.top - margin - view.top)
      : Math.min(0, inside.top - margin - view.top);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (top) panel.scrollBy({ top, behavior: still ? 'auto' : 'smooth' });
  };

  const deselect = () => {
    clearHighlight();
    link = null;
  };

  /** Opens the panel if it is folded away. Returns true when it had to. */
  const openPanel = () => {
    const shell = root.querySelector('.hud-shell');
    if (!shell?.classList.contains('is-collapsed')) return false;
    setHudCollapsed(shell, false);
    window.dispatchEvent(new Event('resize'));
    return true;
  };

  return {
    /** The link that is selected, or null. */
    get link() {
      return link;
    },
    /** Selects link `index` (wrapping), or the first/last one when nothing is selected yet. */
    step(direction) {
      const count = LINK_NAMES.length;
      const next = link === null ? (direction > 0 ? 0 : count - 1) : (link + direction + count) % count;
      const mesh = arm.pickables.find((m) => m.userData.link === next);
      if (mesh) this.select(mesh);
    },
    select(mesh) {
      clearHighlight();
      link = mesh.userData.link;
      highlight();
      showHud();
      // A panel that was folded away is still sliding open: scroll once it has settled.
      if (openPanel()) setTimeout(reveal, 320);
      else reveal();
    },
    clear() {
      deselect();
      root.querySelector('#ra-hud').innerHTML = '<tr><td colspan="2" class="muted">Select a link on the arm to inspect it</td></tr>';
    },
    deselect,
    /** Rebuilds the highlight from the current materials, after a theme change. */
    retint() {
      if (link === null) return;
      clearHighlight();
      highlight();
    },
    refresh() {
      if (link !== null) showHud();
    },
  };
}
