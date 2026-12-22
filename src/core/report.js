/** "Download report (PDF)": opens a technical-report page in its own tab, built from the live HUD so no number exists twice. */

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // local date, as the visitor sees it

export const reportFileName = (route, date = new Date()) => `stellalab-${route}-${isoDay(date)}`;

export const reportMeta = (origin, path, date = new Date()) => `${origin}${path} · ${isoDay(date)}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The same Google Fonts families as the site for labels and code, with a text serif for reading.
const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@400;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,700;1,8..60,400;1,8..60,700&display=swap';

const REPORT_CSS = `
:root { --serif: 'Source Serif 4', Georgia, serif; --sans: Inter, system-ui, sans-serif; --mono: 'JetBrains Mono', Consolas, monospace; }
@page { size: A4; margin: 22mm 20mm 20mm; @bottom-center { content: counter(page) " / " counter(pages); font: 9pt 'Source Serif 4', serif; color: #666; } }
* { box-sizing: border-box; }
body { margin: 0; background: #e9ebef; color: #14171c; font: 11pt/1.5 var(--serif); }
.toolbar { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center; padding: 10px 24px; background: #14171c; color: #e8eaee; font: 13px var(--sans); }
.toolbar button { padding: 7px 16px; border: 0; border-radius: 4px; background: #6346e8; color: #fff; font: 600 13px var(--sans); cursor: pointer; }
.toolbar button:hover { background: #7a5ff0; }
.page { max-width: 210mm; margin: 24px auto; padding: 22mm 20mm; background: #fff; box-shadow: 0 2px 18px rgba(0, 0, 0, 0.18); }
.masthead { padding-bottom: 12px; border-bottom: 2px solid #14171c; }
.kicker { margin: 0 0 6px; font: 600 9pt var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: #6346e8; }
h1 { margin: 0 0 8px; font: 700 22pt/1.2 var(--serif); }
.byline { margin: 0; font: 9.5pt var(--sans); color: #555; }
.abstract { margin: 16px 0 6px; padding: 0 12mm; text-align: justify; font-size: 10pt; }
.abstract > b { display: block; margin-bottom: 3px; font: 700 9pt var(--sans); letter-spacing: 0.1em; text-transform: uppercase; }
h2 { margin: 22px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #b9bdc6; font: 700 13pt var(--serif); break-after: avoid; }
h2 .num { margin-right: 0.4em; color: #6346e8; }
figure { margin: 10px 0 14px; }
figcaption { margin: 4px 0; font-size: 9.5pt; font-style: italic; color: #444; }
.equation { display: grid; grid-template-columns: 1fr auto; align-items: center; margin: 4px 0 10px; break-inside: avoid; }
h3 { margin: 14px 0 4px; font: italic 700 11.5pt var(--serif); break-after: avoid; }
p { margin: 0 0 8px; text-align: justify; hyphens: auto; }
ul, ol { margin: 0 0 8px; padding-left: 20px; }
li { margin-bottom: 3px; }
code { font: 9pt var(--mono); background: #f1f2f5; padding: 0 3px; }
table { width: 100%; margin: 6px 0 4px; border-collapse: collapse; border-top: 1.5px solid #14171c; border-bottom: 1.5px solid #14171c; font: 9pt var(--sans); }
td, th { padding: 3px 6px; border-bottom: 1px solid #d5d8de; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
tr:last-child td { border-bottom: 0; }
td:not(:first-child) { font-variant-numeric: tabular-nums; }
.caption { margin: 0 0 12px; font: italic 9.5pt var(--serif); color: #444; text-align: left; }
.refs ol { font-size: 9.5pt; padding-left: 24px; }
.footer { margin-top: 26px; padding-top: 6px; border-top: 1px solid #b9bdc6; font: 8.5pt var(--sans); color: #666; }
tr, figure, .refs li { break-inside: avoid; }
@media print { body { background: #fff; } .toolbar { display: none; } .page { margin: 0; padding: 0; max-width: none; box-shadow: none; } }
`;

/** Pure: report data in, standalone HTML out. Section and table bodies are trusted markup from the HUD; text fields are escaped. */
export function reportHtml({ kicker, title, abstract, highlight = '', meta, results, sections, references, fileName }) {
  let tableNo = 0;
  const resultsHtml = results.length
    ? `<h2>Measured results</h2>${results.map((r) => `${r.heading ? `<h3>${esc(r.heading)}</h3>` : ''}${r.tableHtml}<p class="caption">Table ${++tableNo}. Values at the time of export.</p>`).join('')}`
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(fileName)}</title><meta name="viewport" content="width=device-width, initial-scale=1"><link href="${FONTS_URL}" rel="stylesheet"><style>${REPORT_CSS}</style></head><body>
<div class="toolbar"><span>Technical report preview</span><button type="button" onclick="document.fonts.ready.then(() => window.print())">Save as PDF</button></div>
<main class="page">
<header class="masthead"><p class="kicker">${esc(kicker)}</p><h1>${esc(title)}</h1><p class="byline">Stella Nguyen · stellalab.dev · ${esc(meta)}</p></header>
${abstract ? `<section class="abstract"><b>Abstract</b><p>${abstract}</p></section>` : ''}
${highlight}
${sections.map((s, i) => `<section><h2><span class="num">${i + 1}.</span>${esc(s.heading)}</h2>${s.html}</section>`).join('\n')}
${resultsHtml}
${references.length ? `<section class="refs"><h2>References</h2><ol>${references.map((r) => `<li>${r}</li>`).join('')}</ol></section>` : ''}
<p class="footer">Generated from the live case study at ${esc(meta)}. Numbers are computed in the browser; the page is the source of truth.</p>
</main></body></html>`;
}

const visible = (el, win) => win.getComputedStyle(el).display !== 'none';

/** Reads the report data from the current pillar's HUD. */
export function collectReport(doc = document, win = window) {
  const clean = (html) => {
    const box = doc.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('button, input, select, textarea, label, svg').forEach((n) => n.remove());
    return box.innerHTML;
  };
  const results = [];
  let heading = '';
  doc.querySelectorAll('.controls > .hud-section-divider, .controls > table.metrics').forEach((el) => {
    if (!visible(el, win)) return;
    if (el.matches('.hud-section-divider')) heading = el.textContent.replace(/^\/\/\s*/, '').toLowerCase().replace(/^./, (c) => c.toUpperCase());
    // A table of single cells is a UI hint ("Select a link..."), not a result.
    else if ([...el.rows].some((r) => r.cells.length > 1)) { results.push({ heading, tableHtml: clean(el.outerHTML) }); heading = ''; }
  });
  // A pillar may supply a written report; otherwise the HUD text and tables are printed.
  const paper = doc.querySelector('.hud-shell')?.reportPaper?.();
  return {
    kicker: doc.querySelector('.kicker')?.textContent ?? '',
    title: doc.querySelector('.panel.case h1')?.textContent ?? doc.title,
    abstract: doc.querySelector('.panel.case .subtitle')?.innerHTML ?? '',
    meta: reportMeta(win.location.origin, win.location.pathname),
    results,
    sections: [...doc.querySelectorAll('.stages details')].map((d) => ({
      heading: d.querySelector('summary').textContent.replace(/^\d+/, '').trim(),
      html: clean(d.querySelector(':scope > div').innerHTML),
    })),
    references: [...doc.querySelectorAll('.report-refs li')].map((li) => li.innerHTML),
    fileName: reportFileName(doc.body.dataset.route ?? 'report'),
    ...(paper && { ...paper, results: [], kicker: `Project report // ${doc.querySelector('.kicker')?.textContent.replace(/\/\//g, '·') ?? ''}` }),
  };
}

/** Opens the report in a new tab, like the CV PDF. A blocked pop-up falls back to printing the HUD page itself. */
export function openReport(doc = document, win = window) {
  const tab = win.open('', '_blank');
  if (!tab) { printReport(doc, win); return; }
  tab.document.open();
  tab.document.write(reportHtml(collectReport(doc, win)));
  tab.document.close();
}

/** Fallback: prints the current pillar's HUD (all sections open) through the print stylesheet. */
export function printReport(doc = document, win = window) {
  const title = doc.title;
  const closed = [...doc.querySelectorAll('.stages details:not([open])')];
  doc.title = reportFileName(doc.body.dataset.route ?? 'report');
  const meta = doc.querySelector('.report-meta');
  if (meta) meta.textContent = reportMeta(win.location.origin, win.location.pathname);
  closed.forEach((d) => { d.open = true; });
  win.addEventListener('afterprint', () => {
    doc.title = title;
    closed.forEach((d) => { d.open = false; });
  }, { once: true });
  win.print();
}
