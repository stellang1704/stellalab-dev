/** Shared HTML helpers for the 6-stage case-study layout (AGENTS.md §5). */
export const STAGES = ['Problem', 'Objective', 'Technical Approach', 'Implementation', 'Evaluation', 'Limitations'];

export function caseStudy({ kicker, title, subtitle, stages, controls = '' }) {
  return `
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
  </section>`;
}

export const fmt = (x, digits = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(2) : x.toFixed(digits);
