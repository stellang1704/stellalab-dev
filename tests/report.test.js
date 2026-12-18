import test from 'node:test';
import assert from 'node:assert/strict';
import { reportFileName, reportMeta } from '../src/core/report.js';

test('the report file name carries the pillar and the date', () => {
  const day = new Date(2026, 11, 12, 10);
  assert.equal(reportFileName('spectrum', day), 'stellalab-spectrum-2026-12-12');
  assert.equal(reportFileName('robotic-arm', day), 'stellalab-robotic-arm-2026-12-12');
});

test('the report header names the page URL and the date', () => {
  assert.equal(reportMeta('https://stellalab.dev', '/spectrum', new Date(2026, 11, 12, 10)), 'https://stellalab.dev/spectrum · 2026-12-12');
});

test('the report page numbers the sections, escapes text fields and lists the results and references', async () => {
  const { reportHtml } = await import('../src/core/report.js');
  const html = reportHtml({
    kicker: 'Pillar 01 · Spectrum', title: 'A <b>title</b>', abstract: 'Short summary.', meta: 'https://x/spectrum · 2026-12-18', fileName: 'stellalab-spectrum-2026-12-18',
    results: [{ heading: 'Verification', tableHtml: '<table><tr><td>V0</td><td>pass</td></tr></table>' }],
    sections: [{ heading: 'Problem', html: '<p>P</p>' }, { heading: 'Objective', html: '<p>O</p>' }],
    references: ['Ref one'],
  });
  assert.match(html, /<title>stellalab-spectrum-2026-12-18<\/title>/);
  assert.match(html, /<h1>A &lt;b&gt;title&lt;\/b&gt;<\/h1>/);
  assert.match(html, /<h2>1&ensp;Problem<\/h2>[\s\S]*<h2>2&ensp;Objective<\/h2>/);
  assert.match(html, /Table 1\. Values at the time of export/);
  assert.match(html, /<h2>References<\/h2><ol><li>Ref one<\/li><\/ol>/);
});
