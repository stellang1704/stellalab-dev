import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const shipped = [...walk('src'), 'index.html', 'README.md'].filter((p) => /\.(js|html|md)$/.test(p));
const read = (p) => readFileSync(p, 'utf8');

test('shipped copy avoids the banned phrases', () => {
  for (const p of shipped) {
    const s = read(p);
    assert.doesNotMatch(s, /spectral renderer/i, `${p}: say "spectral color pipeline (per material)"`);
    assert.doesNotMatch(s, /double precision/i, `${p}: write "double-precision"`);
  }
});

test('the first visible Float64 mention on each page spells out double-precision', () => {
  for (const p of ['src/routes/HomeRoute.js', 'src/routes/AboutRoute.js', 'src/routes/robotic/content.js']) {
    const s = read(p);
    const i = s.search(/Float64(?!Array)/);
    assert.ok(i >= 0, p);
    assert.match(s.slice(Math.max(0, i - 20), i), /double-precision \($|double-precision, $/, `${p}: first Float64 needs the plain-words term`);
  }
});
