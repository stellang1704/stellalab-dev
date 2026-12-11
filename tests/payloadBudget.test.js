import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Model payload per route, in bytes (everything under public/models/<route>). Measured 2026-12-12, about 5 % headroom.
// First-load transfer incl. JS, fonts and the Draco decoder is reported by `npm run measure:load`:
// spectrum 15.97 MB, spatial-imaging 1.91 MB, robotic-arm 4.22 MB (cold cache, 138/21/21 requests).
// Raise a budget only when a model genuinely changes, and say so in the commit.
const BUDGETS = { spectrum: 15_500_000, spatial: 1_400_000, robotic: 3_900_000 };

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
