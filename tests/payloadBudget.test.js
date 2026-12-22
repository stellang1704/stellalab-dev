import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Model payload per route, in bytes (everything under public/models/<route>). Measured 2026-12-22, about 5 % headroom.
// First-load transfer incl. JS, fonts and the Draco decoder is reported by `npm run measure:load`:
// spectrum 11.63 MB, spatial-imaging 1.92 MB, robotic-arm 2.05 MB (cold cache, 138/21/21 requests).
// Raise a budget only when a model genuinely changes, and say so in the commit.
const BUDGETS = { spectrum: 10_700_000, spatial: 1_400_000, robotic: 1_530_000 };

const size = (dir) => readdirSync(dir).reduce((sum, n) => {
  const p = join(dir, n);
  return sum + (statSync(p).isDirectory() ? size(p) : statSync(p).size);
}, 0);

for (const [route, budget] of Object.entries(BUDGETS)) {
  test(`${route} model payload stays within ${(budget / 1e6).toFixed(1)} MB`, () => {
    const bytes = size(join('public', 'models', route));
    assert.ok(bytes <= budget, `${route}: ${bytes} B is over the ${budget} B budget`);
  });
}
