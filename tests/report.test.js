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
  assert.match(html, /<span class="num">1\.<\/span>Problem<\/h2>[\s\S]*<span class="num">2\.<\/span>Objective<\/h2>/);
  assert.match(html, /Table 1\. Values at the time of export/);
  assert.match(html, /<h2>References<\/h2><ol><li>Ref one<\/li><\/ol>/);
});

test('the Spectrum report computes its own figures and only cites listed references', async () => {
  const { spectrumPaper } = await import('../src/routes/spectrum/paper.js');
  const references = ['CIE.', 'Sharma.', 'Jakob.', 'Ohta.', 'McCamy.', 'Colour.'];
  const paper = spectrumPaper({ lut: null, v1a: { patches: 24, mean: 0, max: 0 }, references });
  const body = paper.highlight + paper.sections.map((s) => s.html).join('');
  assert.equal(body.match(/<svg /g).length, 3);
  assert.doesNotMatch(paper.abstract + body, /NaN|undefined|Infinity/);
  const cited = [...body.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]);
  assert.deepEqual([...new Set(cited)].sort(), paper.references.map((_, i) => i + 1));
});

test('the Spatial Imaging and Robotic Arm reports are complete and cite every reference', async () => {
  const { spatialPaper } = await import('../src/routes/spatial/paper.js');
  const { roboticPaper } = await import('../src/routes/robotic/paper.js');
  const references = ['First.', 'Second.'];
  for (const paper of [spatialPaper({ references }), roboticPaper({ references, measure: () => ({ e: 0 }) })]) {
    const body = paper.highlight + paper.sections.map((s) => s.html).join('');
    assert.match(body, /<svg /);
    assert.doesNotMatch(paper.abstract + body, /NaN|undefined|Infinity/);
    assert.deepEqual([...new Set([...body.matchAll(/\[(\d)\]<|\[(\d)\][ .,]/g)].map((m) => m[1] ?? m[2]))].sort(), ['1', '2']);
  }
});
