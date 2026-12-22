import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Router } from '../src/core/Router.js';
import { getHudRevealTargets } from '../src/core/hudShell.js';
import { BOOT_ROUTE_TITLES, resolveNavLabel } from '../src/core/routeManifest.js';

test('Router.normalize redirects /home (case-insensitive) and empty paths to /', () => {
  assert.equal(Router.normalize(''), '/');
  assert.equal(Router.normalize('/'), '/');
  assert.equal(Router.normalize('/home'), '/');
  assert.equal(Router.normalize('/HOME/'), '/');
  assert.equal(Router.normalize('/spectrum/'), '/spectrum');
});

const route = (overrides) => () => Promise.resolve({ default: { id: 't', title: 'T', mount() {}, unmount() {}, ...overrides } });

function makeRouter(routes, sm = { renderer: {}, clearView() {} }) {
  const root = { innerHTML: '' };
  return { root, router: new Router({ root, sm, routes, notFound: route() }) };
}

// The router logs the failure; keep the test output clean.
const quietly = async (fn) => {
  const original = console.error;
  console.error = () => {};
  try {
    await fn();
  } finally {
    console.error = original;
  }
};

test('a route chunk that fails to load shows an error panel with a reload link', async () => {
  const { root, router } = makeRouter({ '/boom': () => Promise.reject(new Error('chunk missing')) });
  await quietly(() => router._swap('/boom'));
  assert.match(root.innerHTML, /failed to load/);
  assert.match(root.innerHTML, /href="\/boom">Reload page/);
  assert.equal(router.current, null);
});

test('a throwing mount is unmounted and replaced by the error panel', async () => {
  let unmounted = false;
  const { root, router } = makeRouter({
    '/boom': route({
      mount() {
        throw new TypeError('bad data');
      },
      unmount() {
        unmounted = true;
      },
    }),
  });
  await quietly(() => router._swap('/boom'));
  assert.ok(unmounted);
  assert.match(root.innerHTML, /failed to load/);
});

test('a WebGL route explains itself instead of mounting without a renderer', async () => {
  let mounted = false;
  const { root, router } = makeRouter(
    { '/gl': route({ requiresWebGL: true, mount() { mounted = true; } }) },
    { renderer: null, clearView() {} },
  );
  await router._swap('/gl');
  assert.equal(mounted, false);
  assert.match(root.innerHTML, /needs WebGL/);
});

test('a malformed percent-encoded slug is treated as unknown', () => {
  const { router } = makeRouter({ '/cgi/:slug': route() });
  assert.equal(router.isKnownRoute('/cgi/%'), false);
});

test('routeManifest matches index.html pre-paint titles and resolves dynamic CGI nav labels', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [path, title] of Object.entries(BOOT_ROUTE_TITLES)) {
    assert.ok(html.includes(`'${path}': '${title}'`), `Missing pre-paint title for ${path}`);
  }
  assert.equal(resolveNavLabel('/cgi'), 'CGI');
  assert.equal(resolveNavLabel('/cgi/core-axis'), 'CORE AXIS');
});

test('getHudRevealTargets includes .sp-stage alongside HUD shell children', () => {
  const toggle = { id: 'toggle' };
  const panel = { id: 'panel' };
  const stage = { id: 'stage' };
  const root = {
    querySelector: (s) => (s === '.hud-shell' ? { children: [toggle, panel] } : null),
    querySelectorAll: (s) => (s.includes('.sp-stage') ? [stage] : []),
  };
  assert.deepEqual(getHudRevealTargets(root), [toggle, panel, stage]);
});
