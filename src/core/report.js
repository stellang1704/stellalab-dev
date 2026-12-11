/** "Download report (PDF)": the HUD itself is the report, printed through the print stylesheet, so no number exists twice. */

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // local date, as the visitor sees it

export const reportFileName = (route, date = new Date()) => `stellalab-${route}-${isoDay(date)}`;

export const reportMeta = (origin, path, date = new Date()) => `${origin}${path} · ${isoDay(date)}`;

/** Prints the current pillar's HUD (all sections open); the browser's "Save as PDF" uses the document title as the file name. */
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
