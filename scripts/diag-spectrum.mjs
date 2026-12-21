import { chromium, firefox, webkit } from 'playwright';

// Temporary CI diagnostic: measures time-to-READY for /spectrum under different Linux WebGL setups.
const variants = {
  'chromium-swiftshader': () =>
    chromium.launch({
      headless: true,
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
    }),
  'chromium-newheadless': () =>
    chromium.launch({
      headless: true,
      channel: 'chromium',
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }),
  'chromium-headed-gl': () =>
    chromium.launch({
      headless: false,
      channel: 'chromium',
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }),
  'chromium-headed-angle-gl': () =>
    chromium.launch({
      headless: false,
      channel: 'chromium',
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=gl'],
    }),
  'firefox-headed': () => firefox.launch({ headless: false }),
  'webkit-headless': () => webkit.launch({ headless: true }),
  'webkit-headed': () => webkit.launch({ headless: false }),
};

const name = process.argv[2];
if (!variants[name]) {
  console.error('Unknown variant', name);
  process.exit(2);
}

const started = Date.now();
const browser = await variants[name]();
console.log(`[${name}] launched in ${Date.now() - started}ms (${browser.version()})`);
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') errors.push(`${msg.type()}: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
await page.addInitScript(() => {
  window.__rafCount = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    window.__rafCount += 1;
    return raf(cb);
  };
});
const t0 = Date.now();
await page.goto('http://localhost:4173/spectrum', { waitUntil: 'load' });
console.log(`[${name}] loaded in ${Date.now() - t0}ms`);
let ready = false;
let state;
for (let i = 0; i < 120; i += 1) {
  state = await page.evaluate(() => {
    const canvas = document.getElementById('gl');
    let renderer = 'no-canvas';
    try {
      const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'context-present';
      } else {
        renderer = 'no-context';
      }
    } catch (err) {
      renderer = `ctx-error: ${err.message}`;
    }
    return {
      loading: document.body.classList.contains('is-loading'),
      route: document.body.dataset.route,
      loaderStyle: document.getElementById('loader')?.getAttribute('style') ?? '',
      loaderClass: document.getElementById('loader')?.className ?? '',
      raf: window.__rafCount,
      renderer,
    };
  });
  if (!state.loading) {
    ready = true;
    break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}
console.log(
  `[${name}] READY=${ready} elapsed=${Date.now() - t0}ms state=${JSON.stringify(state)} errors=${JSON.stringify(errors.slice(0, 5))}`,
);
await browser.close();
