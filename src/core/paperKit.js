// Building blocks for the written PDF reports: figures, tables, MathML equations and SVG charts. Pure strings, no DOM.

export const f = (v, d = 2) => v.toFixed(d);
export const W = 640;

export const svg = (height, label, body) => `<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${label}" style="width:100%;font:11px Inter,system-ui,sans-serif;fill:#333">${body}</svg>`;
export const line = (x1, y1, x2, y2, stroke = '#ccd0d8') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}"/>`;
export const text = (x, y, s, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
export const figure = (n, image, caption) => `<figure>${image}<figcaption>Figure ${n}. ${caption}</figcaption></figure>`;
export const table = (n, head, rows, caption) => `<figure><figcaption>Table ${n}. ${caption}</figcaption><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></figure>`;

export const mi = (s) => `<mi>${s}</mi>`;
export const mn = (s) => `<mn>${s}</mn>`;
export const mo = (s) => `<mo>${s}</mo>`;
/** Parenthesis that stays the height of the text. */
export const par = (s) => `<mo stretchy="false">${s}</mo>`;
export const sub = (a, b) => `<msub>${mi(a)}<mi>${b}</mi></msub>`;
export const sup = (a, b) => `<msup>${a}${b}</msup>`;
export const frac = (a, b) => `<mfrac><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`;
export const equation = (n, body) => `<div class="equation"><math display="block"><mrow>${body}</mrow></math><span>(${n})</span></div>`;

/**
 * Line chart with linear axes. series: [{ name, colour, dash, points: [[x, y]] }]; xTicks and yTicks are data values.
 */
export function lineChart({ label, series, xTicks, yTicks, xTitle, yTitle }) {
  const [x0, x1] = [xTicks[0], xTicks.at(-1)];
  const [y0, y1] = [yTicks[0], yTicks.at(-1)];
  const x = (v) => 50 + ((v - x0) / (x1 - x0)) * 580;
  const y = (v) => 185 - ((v - y0) / (y1 - y0)) * 155;
  const grid = yTicks.map((v) => `${line(50, y(v), 630, y(v))}${text(44, y(v) + 4, v, 'end')}`).join('');
  const axis = xTicks.map((v) => text(x(v), 201, v, 'middle')).join('');
  const curves = series.map((s, k) => {
    const points = s.points.map(([a, b]) => `${f(x(a), 1)},${f(y(b), 1)}`).join(' ');
    const lx = 130 + k * 170;
    return `<polyline points="${points}" fill="none" stroke="${s.colour}" stroke-width="1.6" stroke-dasharray="${s.dash ?? ''}"/><line x1="${lx}" y1="10" x2="${lx + 24}" y2="10" stroke="${s.colour}" stroke-width="2" stroke-dasharray="${s.dash ?? ''}"/>${text(lx + 30, 14, s.name)}`;
  }).join('');
  return svg(220, label, `${grid}${line(50, 185, 630, 185, '#666')}${axis}${curves}${text(10, 14, yTitle)}${text(340, 217, xTitle, 'middle')}`);
}
