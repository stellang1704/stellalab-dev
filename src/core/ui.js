import { gsap } from 'gsap';

/** Shared HTML helpers for the 6-stage case-study layout. */
export const STAGES = ['Problem', 'Objective', 'Technical Approach', 'Implementation', 'Evaluation', 'Limitations'];

export function caseStudy({ name, kicker, title, subtitle, stages, controls = '' }) {
  const collapsed = typeof window !== 'undefined' && isCompactOrPortrait();
  const collapsedLabel = 'Info & Controls';
  const toggleLabel = collapsed ? collapsedLabel : 'Minimize HUD';
  const tipLabel = collapsed ? 'Expand HUD' : 'Minimize HUD';
  return `
  <div class="hud-shell${collapsed ? ' is-collapsed' : ''}">
    <button type="button" class="hud-toggle" aria-expanded="${!collapsed}" aria-label="${toggleLabel}">
      <svg class="icon-close" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
      <svg class="icon-expand" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2 5h2M8 5h6M2 11h6M12 11h2" />
        <circle cx="6" cy="5" r="2" />
        <circle cx="10" cy="11" r="2" />
      </svg>
      <span class="hud-toggle-label" aria-hidden="true">${collapsedLabel}</span>
      <span class="hud-toggle-tip" aria-hidden="true">${tipLabel}</span>
    </button>
    <section class="panel case">
      <div class="hud-sheet-bar">
        <button type="button" class="hud-sheet-handle" aria-label="Expand or shrink controls sheet" aria-expanded="false"><span></span></button>
      </div>
      <div class="hud-sheet-body">
        <p class="kicker">${kicker}</p>
        <h1>${title}</h1>
        <p class="subtitle">${subtitle}</p>
        ${controls ? `<div class="controls">${controls}</div>` : ''}
        <div class="stages">
          ${STAGES.map(
            (s, i) => `<details ${i === 0 ? 'open' : ''}><summary><span>0${i + 1}</span>${s}</summary><div>${stages[s] ?? '<p class="muted">Pending.</p>'}</div></details>`,
          ).join('')}
        </div>
      </div>
    </section>
  </div>`;
}

export function setHudCollapsed(shell, collapsed) {
  if (!shell) return false;
  const next = Boolean(collapsed);
  shell.classList.toggle('is-collapsed', next);
  if (next) {
    shell.classList.toggle('is-sheet-full', false);
    shell.querySelector('.hud-sheet-handle')?.setAttribute('aria-expanded', 'false');
  }
  const toggle = shell.querySelector('.hud-toggle');
  if (toggle) {
    // The accessible name repeats the visible pill text while collapsed.
    const label = next ? toggle.querySelector('.hud-toggle-label')?.textContent ?? 'Expand HUD' : 'Minimize HUD';
    toggle.setAttribute('aria-expanded', String(!next));
    toggle.setAttribute('aria-label', label);
    const tip = toggle.querySelector('.hud-toggle-tip');
    if (tip) tip.textContent = next ? 'Expand HUD' : 'Minimize HUD';
  }
  return next;
}

export const fmt = (x, digits = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(digits);

export const isCompactOrPortrait = (w = window.innerWidth, h = window.innerHeight) => w <= 900 || h > w;

const viewOffsetTweens = new WeakMap();

/** Smoothly eases camera view-offset changes on HUD/mode toggles; applies instantly on mount or resize. */
export function setSmoothViewOffset(camera, w, h, x, y) {
  const prev = viewOffsetTweens.get(camera);
  prev?.tween?.kill();
  const v = camera.view;
  const reduced = typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const canEase = !reduced && v && v.fullWidth === w && v.fullHeight === h
    && (Math.abs(v.offsetX - x) >= 1 || Math.abs(v.offsetY - y) >= 1);
  if (!canEase) {
    viewOffsetTweens.delete(camera);
    camera.setViewOffset(w, h, x, y, w, h);
    return;
  }
  const cur = { x: v.offsetX, y: v.offsetY };
  const tween = gsap.to(cur, {
    x,
    y,
    duration: 0.24,
    ease: 'power2.out',
    onUpdate: () => camera.setViewOffset(w, h, Math.round(cur.x), Math.round(cur.y), w, h),
    onComplete: () => viewOffsetTweens.delete(camera),
  });
  viewOffsetTweens.set(camera, { tween });
}

/** Shifts camera frustum clear of the expanded HUD (left on desktop, up above the mobile sheet). */
export function applyHudViewOffset(camera, root, w, h) {
  const hudCollapsed = root.querySelector('.hud-shell')?.classList.contains('is-collapsed');
  const offsetY = w <= 900 && !hudCollapsed ? Math.round(h * 0.175) : -Math.round(h * 0.045);
  const hudW = !isCompactOrPortrait(w, h) && !hudCollapsed ? (root.querySelector('.panel.case')?.getBoundingClientRect().width || 480) : 0;
  setSmoothViewOffset(camera, w, h, Math.round(hudW * 0.45), offsetY);
}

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

const COMPASS_DIRS = [
  { key: 'w', label: 'W', offset: 0 },
  { key: 'd', label: 'D', offset: 90 },
  { key: 's', label: 'S', offset: 180 },
  { key: 'a', label: 'A', offset: -90 },
];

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

// Global fixed-position tooltip so HUD overflow/scrollbars never clip [data-tip]
if (typeof document !== 'undefined') {
  let tipEl = null;
  let activeBtn = null;
  const ensureTip = () => {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'hud-tooltip';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    return tipEl;
  };
  const displayTip = (btn, text = btn.dataset.tip) => {
    if (!text) return;
    activeBtn = btn;
    const el = ensureTip();
    el.textContent = text;
    el.classList.add('is-visible');
    const r = btn.getBoundingClientRect();
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width * 0.5 - tw * 0.5));
    const top = r.top - th - 8 >= 8 ? r.top - th - 8 : r.bottom + 8;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  };
  const showTip = (e) => {
    const btn = e.target?.closest?.('button[data-tip]');
    if (!btn || !btn.dataset.tip) return;
    if (e.type === 'pointerover' && (e.pointerType !== 'mouse' || window.matchMedia?.('(hover: none)').matches)) return;
    if (e.type === 'focusin' && !btn.matches?.(':focus-visible')) return;
    displayTip(btn);
  };
  const hideTip = (e) => {
    if (!tipEl || !activeBtn) return;
    if (e?.type === 'pointerout' && e.relatedTarget && activeBtn.contains(e.relatedTarget)) return;
    activeBtn = null;
    tipEl.classList.remove('is-visible');
  };
  document.addEventListener('pointerover', showTip, true);
  document.addEventListener('pointerout', hideTip, true);
  document.addEventListener('focusin', showTip, true);
  document.addEventListener('focusout', hideTip, true);
  document.addEventListener('scroll', hideTip, true);

  // Touch long-press: hold a button to inspect its tooltip; release hides it without firing click.
  let holdTip = null;
  let suppressNextClick = false;
  const clearHoldTip = () => {
    if (!holdTip) return;
    clearTimeout(holdTip.timer);
    if (holdTip.shown) hideTip();
    holdTip = null;
  };
  const TOUCH_TIP_SEL = 'button[data-tip], button.hud-toggle, button.back-to-top, button.theme-toggle';
  document.addEventListener('pointerdown', (e) => {
    suppressNextClick = false;
    if (e.pointerType === 'mouse') return;
    clearHoldTip();
    const btn = e.target?.closest?.(TOUCH_TIP_SEL);
    const tipText = btn?.dataset.tip || btn?.querySelector('.hud-toggle-tip')?.textContent || btn?.getAttribute('aria-label');
    if (!btn || !tipText) return;
    const state = { id: e.pointerId, x: e.clientX, y: e.clientY, shown: false, timer: 0 };
    state.timer = setTimeout(() => {
      if (holdTip !== state) return;
      state.shown = true;
      suppressNextClick = true;
      displayTip(btn, tipText);
    }, 380);
    holdTip = state;
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!holdTip || e.pointerId !== holdTip.id) return;
    if (Math.hypot(e.clientX - holdTip.x, e.clientY - holdTip.y) > 10) clearHoldTip();
  }, true);
  document.addEventListener('pointerup', (e) => {
    clearHoldTip();
    if (e.pointerType !== 'mouse') {
      const btn = e.target?.closest?.('button, .btn');
      if (btn) requestAnimationFrame(() => btn.blur());
    }
  }, true);
  document.addEventListener('pointercancel', clearHoldTip, true);
  document.addEventListener('contextmenu', (e) => {
    if ((holdTip || suppressNextClick) && e.target?.closest?.(TOUCH_TIP_SEL)) e.preventDefault();
  }, true);
  document.addEventListener('click', (e) => {
    if (!suppressNextClick) return;
    suppressNextClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // Mobile bottom-sheet 3-detent drag + tap (collapsed <-> mini 40dvh <-> full)
  let sheetDrag = null;
  const setSheetFull = (shell, full) => {
    shell.classList.toggle('is-sheet-full', full);
    shell.querySelector('.hud-sheet-handle')?.setAttribute('aria-expanded', String(full));
    window.dispatchEvent(new Event('resize'));
  };
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const bar = e.target?.closest?.('.hud-sheet-bar');
    if (!bar) return;
    const shell = bar.closest('.hud-shell');
    const panel = shell?.querySelector('.panel.case');
    if (!shell || !panel) return;
    const minH = Math.round(window.innerHeight * 0.4);
    const maxH = Math.max(minH + 60, window.innerHeight - 128);
    sheetDrag = {
      id: e.pointerId,
      bar,
      shell,
      panel,
      toggle: shell.querySelector('button.hud-toggle'),
      startY: e.clientY,
      startH: panel.getBoundingClientRect().height,
      minH,
      maxH,
      moved: false,
    };
    bar.setPointerCapture?.(e.pointerId);
  });
  document.addEventListener('pointermove', (e) => {
    if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
    const dy = e.clientY - sheetDrag.startY;
    if (!sheetDrag.moved && Math.abs(dy) < 6) return;
    if (!sheetDrag.moved) {
      sheetDrag.moved = true;
      sheetDrag.panel.style.transition = 'none';
      if (sheetDrag.toggle) sheetDrag.toggle.style.transition = 'none';
    }
    const h = Math.max(0, Math.min(sheetDrag.maxH, Math.round(sheetDrag.startH - dy)));
    sheetDrag.panel.style.height = `${h}px`;
    sheetDrag.panel.style.maxHeight = `${h}px`;
    if (sheetDrag.toggle) sheetDrag.toggle.style.bottom = `${h + 10}px`;
  });
  const endSheetDrag = (e) => {
    if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
    const d = sheetDrag;
    sheetDrag = null;
    d.bar.releasePointerCapture?.(e.pointerId);
    d.panel.style.transition = '';
    d.panel.style.height = '';
    d.panel.style.maxHeight = '';
    if (d.toggle) {
      d.toggle.style.transition = '';
      d.toggle.style.bottom = '';
    }
    const dy = e.clientY - d.startY;
    const wasFull = d.shell.classList.contains('is-sheet-full');
    if (!d.moved || Math.abs(dy) < 12) {
      setSheetFull(d.shell, !wasFull);
      return;
    }
    const endH = d.startH - dy;
    const closeThreshold = d.minH * 0.65;
    if (endH < closeThreshold || (!wasFull && dy > 48)) {
      setHudCollapsed(d.shell, true);
      window.dispatchEvent(new Event('resize'));
      return;
    }
    const mid = (d.minH + d.maxH) / 2;
    const full = wasFull ? !(dy > 32 || endH < mid) : (dy < -32 || endH > mid);
    setSheetFull(d.shell, full);
  };
  document.addEventListener('pointerup', endSheetDrag);
  document.addEventListener('pointercancel', endSheetDrag);
  document.addEventListener('click', (e) => {
    if (e.detail !== 0) return; // keyboard activation only; pointer handled above
    const handle = e.target?.closest?.('.hud-sheet-handle');
    const shell = handle?.closest('.hud-shell');
    if (shell) setSheetFull(shell, !shell.classList.contains('is-sheet-full'));
  });

  // Mobile: a clean tap on the 3D canvas dismisses the open bottom sheet (orbit drags keep it open).
  let glTap = null;
  document.addEventListener('pointerdown', (e) => {
    if (window.innerWidth > 900 || e.target?.id !== 'gl') {
      glTap = null;
      return;
    }
    const shell = document.querySelector('.hud-shell:not(.is-collapsed)');
    glTap = shell ? { id: e.pointerId, x: e.clientX, y: e.clientY, shell } : null;
  });
  document.addEventListener('pointerup', (e) => {
    if (!glTap || e.pointerId !== glTap.id) return;
    const t = glTap;
    glTap = null;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6 && !t.shell.classList.contains('is-collapsed')) {
      setHudCollapsed(t.shell, true);
      window.dispatchEvent(new Event('resize'));
    }
  });
  document.addEventListener('pointercancel', () => { glTap = null; });
}
