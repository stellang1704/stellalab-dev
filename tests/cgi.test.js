import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderGalleryThumb } from '../src/routes/CgiDetailRoute.js';
import { CGI_PROJECTS } from '../src/data/cgiProjects.js';

// 2D context stand-in: every method is a no-op, gradients accept color stops.
const gradient = { addColorStop() {} };
const context = new Proxy(
  { createRadialGradient: () => gradient },
  { get: (target, key) => target[key] ?? (() => {}), set: () => true },
);
const canvas = { getContext: () => context };

test('every gallery entry without an image renders its canvas fallback', () => {
  const fallbacks = CGI_PROJECTS.flatMap((p) => p.gallery.filter((g) => !g.imageUrl).map((g) => [p, g]));
  assert.ok(fallbacks.length > 0, 'catalog has no canvas fallback left to check');
  for (const [project, item] of fallbacks) {
    for (const theme of ['light', 'dark']) renderGalleryThumb(canvas, item, project, theme);
  }
});

test('the pre-paint slug list in index.html matches the catalog', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const slugs = [...html.match(/var slugs = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(slugs, CGI_PROJECTS.map((p) => p.slug));
});
