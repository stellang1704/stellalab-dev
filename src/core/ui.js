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
