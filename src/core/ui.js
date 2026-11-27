/** Shared HTML helpers for the 6-stage case-study layout (AGENTS.md §5). */
export const STAGES = ['Problem', 'Objective', 'Technical Approach', 'Implementation', 'Evaluation', 'Limitations'];

export function caseStudy({ kicker, title, subtitle, stages, controls = '' }) {
  return `
  <div class="hud-shell">
    <button type="button" class="hud-toggle" aria-expanded="true" aria-label="Minimize HUD">
      <svg class="icon-close" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
      <svg class="icon-expand" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9.5 6.5L13.5 2.5M9.5 2.5h4v4" />
        <path d="M6.5 9.5L2.5 13.5M6.5 13.5h-4v-4" />
      </svg>
      <span class="hud-toggle-tip" aria-hidden="true">Minimize HUD</span>
    </button>
    <section class="panel case">
      <p class="kicker">${kicker}</p>
      <h1>${title}</h1>
      <p class="subtitle">${subtitle}</p>
      ${controls ? `<div class="controls">${controls}</div>` : ''}
      <div class="stages">
        ${STAGES.map(
          (s, i) => `<details ${i === 0 ? 'open' : ''}><summary><span>0${i + 1}</span>${s}</summary><div>${stages[s] ?? '<p class="muted">Pending.</p>'}</div></details>`,
        ).join('')}
      </div>
    </section>
  </div>`;
}

export function setHudCollapsed(shell, collapsed) {
  if (!shell) return false;
  const next = Boolean(collapsed);
  shell.classList.toggle('is-collapsed', next);
  const toggle = shell.querySelector('.hud-toggle');
  if (toggle) {
    const label = next ? 'Expand HUD' : 'Minimize HUD';
    toggle.setAttribute('aria-expanded', String(!next));
    toggle.setAttribute('aria-label', label);
    const tip = toggle.querySelector('.hud-toggle-tip');
    if (tip) tip.textContent = label;
  }
  return next;
}

export const fmt = (x, digits = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(digits);

export const isCompactOrPortrait = (w = window.innerWidth, h = window.innerHeight) => w <= 900 || h > w;

/** Shifts camera frustum left of the expanded desktop HUD and clear of the fixed top navbar. */
export function applyHudViewOffset(camera, root, w, h) {
  const offsetY = -Math.round(h * 0.045);
  const hudCollapsed = root.querySelector('.hud-shell')?.classList.contains('is-collapsed');
  const hudW = !isCompactOrPortrait(w, h) && !hudCollapsed ? (root.querySelector('.panel.case')?.getBoundingClientRect().width || 480) : 0;
  camera.setViewOffset(w, h, Math.round(hudW * 0.45), offsetY, w, h);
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
  const showTip = (e) => {
    const btn = e.target?.closest?.('button[data-tip]');
    if (!btn || !btn.dataset.tip) return;
    if (e.type === 'pointerover' && window.matchMedia?.('(hover: none)').matches) return;
    activeBtn = btn;
    const el = ensureTip();
    el.textContent = btn.dataset.tip;
    el.classList.add('is-visible');
    const r = btn.getBoundingClientRect();
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width * 0.5 - tw * 0.5));
    const top = r.top - th - 8 >= 8 ? r.top - th - 8 : r.bottom + 8;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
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
}
