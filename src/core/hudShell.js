import { gsap } from 'gsap';
import { openReport } from './report.js';

/**
 * Deep HUD Shell & Viewport Framing module.
 * Owns case-study shell markup, 3-detent mobile bottom-sheet transitions, safe-area camera
 * view-offset math, and pointer gestures behind one narrow seam.
 */

export const STAGES = ['Problem', 'Objective', 'Technical Approach', 'Implementation', 'Evaluation', 'Limitations'];

export const fmt = (x, digits = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(digits);

export const isCompactOrPortrait = (w = window.innerWidth, h = window.innerHeight) => w <= 900 || h > w;

export function caseStudy({ name, kicker, title, subtitle, stages, controls = '', references = [] }) {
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
        <div class="hud-kicker-row">
          <p class="kicker">${kicker}</p>
          <button type="button" class="hud-report" aria-label="Download report (PDF)" data-tip="Download report (PDF)"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg></button>
        </div>
        <h1>${title}</h1>
        <p class="subtitle">${subtitle}</p>
        <p class="report-meta"></p>
        ${controls ? `<div class="controls">${controls}</div>` : ''}
        <div class="stages">
          ${STAGES.map(
            (s, i) => `<details ${i === 0 ? 'open' : ''}><summary><span>0${i + 1}</span>${s}</summary><div>${stages[s] ?? '<p class="muted">Pending.</p>'}</div></details>`,
          ).join('')}
        </div>
        ${references.length ? `<section class="report-refs"><h2>References</h2><ol>${references.map((r) => `<li>${r}</li>`).join('')}</ol></section>` : ''}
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
    const label = next ? toggle.querySelector('.hud-toggle-label')?.textContent ?? 'Expand HUD' : 'Minimize HUD';
    toggle.setAttribute('aria-expanded', String(!next));
    toggle.setAttribute('aria-label', label);
    const tip = toggle.querySelector('.hud-toggle-tip');
    if (tip) tip.textContent = next ? 'Expand HUD' : 'Minimize HUD';
  }
  return next;
}

/** Pure 3-detent mobile sheet state transition: returns 'collapsed' | 'mini' | 'full'. */
export function resolveNextSheetDetent({ wasFull, moved, dy, startH, minH, maxH }) {
  if (!moved || Math.abs(dy) < 12) return wasFull ? 'mini' : 'full';
  const endH = startH - dy;
  if (endH < minH * 0.65 || (!wasFull && dy > 48)) return 'collapsed';
  const mid = (minH + maxH) / 2;
  const full = wasFull ? !(dy > 32 || endH < mid) : (dy < -32 || endH > mid);
  return full ? 'full' : 'mini';
}

/** Pure camera view-offset math for desktop side-panel, mobile bottom sheet, and optional obstacle rects. */
export function computeHudViewOffset({ w, h, hudCollapsed, hudWidth = 480, topObstacleBottom = null, bottomObstacleTop = null, biasY = 0 }) {
  const compact = isCompactOrPortrait(w, h);
  if (!compact) {
    const hudW = hudCollapsed ? 0 : hudWidth;
    return { x: Math.round(hudW * 0.45), y: -Math.round(h * 0.045) };
  }
  const sheetOpen = w <= 900 && !hudCollapsed;
  if (topObstacleBottom !== null || bottomObstacleTop !== null) {
    const top = topObstacleBottom ?? 0;
    const bottom = sheetOpen ? Math.round(h * 0.6) : (bottomObstacleTop ?? h);
    return { x: 0, y: Math.round(h * 0.5 - (top + bottom) * 0.5 + biasY) };
  }
  return { x: 0, y: sheetOpen ? Math.round(h * 0.175) : -Math.round(h * 0.045) };
}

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
export function applyHudViewOffset(camera, root, w, h, { topObstacleBottom = null, bottomObstacleTop = null, biasY = 0 } = {}) {
  const hudCollapsed = Boolean(root.querySelector('.hud-shell')?.classList.contains('is-collapsed'));
  const hudWidth = root.querySelector('.panel.case')?.getBoundingClientRect().width || 480;
  const { x, y } = computeHudViewOffset({ w, h, hudCollapsed, hudWidth, topObstacleBottom, bottomObstacleTop, biasY });
  setSmoothViewOffset(camera, w, h, x, y);
}

/** Returns route reveal targets owned by the HUD shell (keeps Router decoupled from HUD DOM classes). */
export function getHudRevealTargets(root) {
  if (!root || typeof root.querySelector !== 'function') return null;
  const hudShell = root.querySelector('.hud-shell');
  if (!hudShell?.children?.length) return null;
  const extras = typeof root.querySelectorAll === 'function' ? [...root.querySelectorAll('.si-depth-pip, .sp-stage')] : [];
  return [...hudShell.children, ...extras];
}

let shellBound = false;

/** Binds HUD toggle, 3-detent mobile bottom-sheet drag, and 3D canvas tap-to-dismiss once per app. */
export function initHudShell(onLayoutChange = () => window.dispatchEvent(new Event('resize'))) {
  if (shellBound || typeof document === 'undefined') return;
  shellBound = true;

  const setSheetFull = (shell, full) => {
    shell.classList.toggle('is-sheet-full', full);
    shell.querySelector('.hud-sheet-handle')?.setAttribute('aria-expanded', String(full));
    onLayoutChange();
  };

  // Toggle button click (expand/collapse HUD)
  document.addEventListener('click', (e) => {
    if (e.target?.closest?.('.hud-report')) { openReport(); return; }
    const hudToggle = e.target?.closest?.('.hud-toggle');
    if (hudToggle) {
      const shell = hudToggle.closest('.hud-shell');
      if (shell) {
        setHudCollapsed(shell, !shell.classList.contains('is-collapsed'));
        onLayoutChange();
      }
      return;
    }
    if (e.detail !== 0) return; // keyboard activation of sheet handle; pointer handled below
    const handle = e.target?.closest?.('.hud-sheet-handle');
    const shell = handle?.closest('.hud-shell');
    if (shell) setSheetFull(shell, !shell.classList.contains('is-sheet-full'));
  });

  // Mobile bottom-sheet 3-detent drag (collapsed <-> mini 40dvh <-> full)
  let sheetDrag = null;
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
    const next = resolveNextSheetDetent({
      wasFull: d.shell.classList.contains('is-sheet-full'),
      moved: d.moved,
      dy: e.clientY - d.startY,
      startH: d.startH,
      minH: d.minH,
      maxH: d.maxH,
    });
    if (next === 'collapsed') {
      setHudCollapsed(d.shell, true);
      onLayoutChange();
    } else {
      setSheetFull(d.shell, next === 'full');
    }
  };
  document.addEventListener('pointerup', endSheetDrag);
  document.addEventListener('pointercancel', endSheetDrag);

  // Mobile: clean tap on the 3D canvas dismisses the open bottom sheet (orbit drags keep it open).
  let glTap = null;
  document.addEventListener('pointerdown', (e) => {
    const id = e.target?.id;
    if (window.innerWidth > 900 || (id !== 'gl' && id !== 'sp-canvas')) {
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
    if (!e.keepHudOpen && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6 && !t.shell.classList.contains('is-collapsed')) {
      setHudCollapsed(t.shell, true);
      onLayoutChange();
    }
  });
  document.addEventListener('pointercancel', () => { glTap = null; });
}
