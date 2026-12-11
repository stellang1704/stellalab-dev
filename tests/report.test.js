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
