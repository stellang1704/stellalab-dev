/**
 * Directional WASD compass and touch virtual joystick.
 * Self-contained module extracted from ui.js so HUD shell and compass evolve independently.
 */

const COMPASS_DIRS = [
  { key: 'w', label: 'W', offset: 0 },
  { key: 'd', label: 'D', offset: 90 },
  { key: 's', label: 'S', offset: 180 },
  { key: 'a', label: 'A', offset: -90 },
];

/** Projects a horizontal world forward vector onto the camera screen plane (deg clockwise from screen up). */
export function computeCompassAngle(m, fwdX, fwdZ) {
  let rx = m[0];
  let rz = m[2];
  const rLen = Math.hypot(rx, rz);
  if (rLen > 1e-6) {
    rx /= rLen;
    rz /= rLen;
  } else {
    rx = 1;
    rz = 0;
  }
  const ux = rz;
  const uz = -rx;
  const sx = fwdX * rx + fwdZ * rz;
  const sy = fwdX * ux + fwdZ * uz;
  return Math.atan2(sx, sy) * (180 / Math.PI);
}

/** Maps screen-space stick drag (jx right, jy up) onto WASD axes given compass bearing in deg. */
export function screenStickToWasd(jx, jy, compassDeg) {
  const rad = (compassDeg * Math.PI) / 180;
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  return {
    forward: Math.max(-1, Math.min(1, jx * s + jy * c)),
    strafe: Math.max(-1, Math.min(1, jx * c - jy * s)),
  };
}

/**
 * WASD directional compass with a built-in virtual joystick: the letters turn with the view, so they
 * show where each key flies on screen. The `vertical` (flight) variant adds two elevation buttons with
 * an altitude readout, and its centre arrow points where the drone is actually moving.
 */
export function createWasdCompass({ vertical = false, bottom = false } = {}) {
  const el = document.createElement('div');
  el.className = ['wasd-compass', bottom && 'wasd-compass--bottom', vertical && 'wasd-compass--flight'].filter(Boolean).join(' ');
  el.setAttribute('aria-hidden', 'true');
  el.hidden = true;
  el.innerHTML = `
    <svg class="wasd-compass-svg" viewBox="0 0 92 92" width="92" height="92">
      <circle class="wasd-ring" cx="46" cy="46" r="40" />
      <circle class="wasd-inner" cx="46" cy="46" r="16" />
      <g class="wasd-needle">
        ${vertical ? '<polygon points="46,29 55,56 46,50 37,56" class="wasd-heading" />' : `<line x1="46" y1="30" x2="46" y2="62" class="wasd-axis" />
        <line x1="30" y1="46" x2="62" y2="46" class="wasd-axis" />
        <polygon points="46,18 41,28 51,28" class="wasd-arrow" />`}
      </g>
      ${COMPASS_DIRS.map((d) => `<text class="wasd-lbl" data-dir="${d.key}" x="46" y="46" text-anchor="middle" dominant-baseline="central">${d.label}</text>`).join('')}
      <circle class="wasd-knob" cx="46" cy="46" r="9" />
    </svg>
    ${vertical ? '<div class="wasd-elev"><span data-dir="q">Q ▼</span><output></output><span data-dir="e">▲ E</span></div>' : ''}
  `;
  const svg = el.querySelector('.wasd-compass-svg');
  const needle = el.querySelector('.wasd-needle');
  const knob = el.querySelector('.wasd-knob');
  const lbls = Object.fromEntries([...el.querySelectorAll('[data-dir]')].map((n) => [n.dataset.dir, n]));
  const altitudeOut = el.querySelector('output');
  const axis = { forward: 0, strafe: 0, elev: 0 };
  let lastAngle = 0;
  let renderedAngle = null;
  let renderedHeading = null;
  let lastMask = -1;
  let stickId = null;
  let stickX = 0;
  let stickY = 0;

  const updateStickFromEvent = (e) => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dx = ((e.clientX - r.left) / r.width) * 92 - 46;
    const dy = ((e.clientY - r.top) / r.height) * 92 - 46;
    const maxR = 24;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxR ? maxR / dist : 1;
    const cx = dx * scale;
    const cy = dy * scale;
    knob.setAttribute('cx', (46 + cx).toFixed(1));
    knob.setAttribute('cy', (46 + cy).toFixed(1));
    stickX = cx / maxR;
    stickY = -cy / maxR;
    const mapped = screenStickToWasd(stickX, stickY, lastAngle);
    axis.forward = Math.abs(mapped.forward) > 0.12 ? mapped.forward : 0;
    axis.strafe = Math.abs(mapped.strafe) > 0.12 ? mapped.strafe : 0;
  };

  const resetStick = () => {
    stickId = null;
    stickX = 0;
    stickY = 0;
    axis.forward = 0;
    axis.strafe = 0;
    el.classList.remove('is-dragging');
    knob.setAttribute('cx', '46');
    knob.setAttribute('cy', '46');
  };

  svg.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    svg.setPointerCapture?.(e.pointerId);
    el.classList.add('is-dragging');
    updateStickFromEvent(e);
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) updateStickFromEvent(e);
  });
  svg.addEventListener('pointerup', (e) => {
    if (e.pointerId === stickId) resetStick();
  });
  svg.addEventListener('pointercancel', (e) => {
    if (e.pointerId === stickId) resetStick();
  });

  if (vertical) {
    /** Press and hold: drives one axis until the pointer lifts or leaves. */
    const bindHold = (node, name, value) => {
      const stop = () => {
        if (axis[name] === value) axis[name] = 0;
      };
      node.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        axis[name] = value;
      });
      node.addEventListener('pointerup', stop);
      node.addEventListener('pointercancel', stop);
      node.addEventListener('pointerleave', stop);
    };
    bindHold(lbls.q, 'elev', -1);
    bindHold(lbls.e, 'elev', 1);
  }

  return {
    el,
    axis,
    setVisible(vis) {
      el.hidden = !vis;
      if (!vis) {
        resetStick();
        axis.elev = 0;
      }
    },
    update(camera, fwdX, fwdZ, keys, altitude) {
      if (el.hidden) return;
      const deg = Math.round(computeCompassAngle(camera.matrixWorld.elements, fwdX, fwdZ) * 2) / 2;
      lastAngle = deg;
      if (stickId !== null) {
        const mapped = screenStickToWasd(stickX, stickY, deg);
        axis.forward = Math.abs(mapped.forward) > 0.12 ? mapped.forward : 0;
        axis.strafe = Math.abs(mapped.strafe) > 0.12 ? mapped.strafe : 0;
      }
      if (deg !== renderedAngle) {
        renderedAngle = deg;
        for (const d of COMPASS_DIRS) {
          const rad = ((deg + d.offset) * Math.PI) / 180;
          lbls[d.key].setAttribute('x', (46 + 30 * Math.sin(rad)).toFixed(1));
          lbls[d.key].setAttribute('y', (46 - 30 * Math.cos(rad)).toFixed(1));
        }
      }
      const wOn = keys.has('KeyW') || (!vertical && keys.has('ArrowUp')) || axis.forward > 0.25;
      const dOn = keys.has('KeyD') || (!vertical && keys.has('ArrowRight')) || axis.strafe > 0.25;
      const sOn = keys.has('KeyS') || (!vertical && keys.has('ArrowDown')) || axis.forward < -0.25;
      const aOn = keys.has('KeyA') || (!vertical && keys.has('ArrowLeft')) || axis.strafe < -0.25;
      const eOn = vertical && (keys.has('KeyE') || axis.elev > 0);
      const qOn = vertical && (keys.has('KeyQ') || axis.elev < 0);
      // The flight arrow follows the combined input (W + D points diagonally); at rest it shows forward.
      let heading = deg;
      if (vertical) {
        const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + axis.forward;
        const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + axis.strafe;
        const moving = Math.hypot(forward, strafe) > 0.12;
        if (moving) heading += Math.atan2(strafe, forward) * (180 / Math.PI);
        el.classList.toggle('is-moving', moving);
        const text = `${altitude.toFixed(1)} m`;
        if (altitudeOut.textContent !== text) altitudeOut.textContent = text;
      }
      if (heading !== renderedHeading) {
        renderedHeading = heading;
        needle.style.transform = `rotate(${heading}deg)`;
      }
      const mask = (wOn ? 1 : 0) | (dOn ? 2 : 0) | (sOn ? 4 : 0) | (aOn ? 8 : 0) | (eOn ? 16 : 0) | (qOn ? 32 : 0);
      if (mask !== lastMask) {
        lastMask = mask;
        lbls.w.classList.toggle('is-active', wOn);
        lbls.d.classList.toggle('is-active', dOn);
        lbls.s.classList.toggle('is-active', sOn);
        lbls.a.classList.toggle('is-active', aOn);
        if (vertical) {
          lbls.e.classList.toggle('is-active', eOn);
          lbls.q.classList.toggle('is-active', qOn);
        }
      }
    },
  };
}
