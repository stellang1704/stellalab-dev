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
  'chromium-headed-swiftshader': () =>
    chromium.launch({
      headless: false,
      channel: 'chromium',
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
    }),
  'chromium-headed-gl': () =>
    chromium.launch({
      headless: false,
      channel: 'chromium',
      args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }),
  'firefox-headed': () => firefox.launch({ headless: false }),
  'webkit-headless': () => webkit.launch({ headless: true }),
};

const name = process.argv[2];
if (!variants[name]) {
  console.error('Unknown variant', name);
  process.exit(2);
}

const started = Date.now();
const browser = await variants[name]();
console.log(`[${name}] launched in ${Date.now() - started}ms (${browser.version()})`);
try {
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
  console.log(`[${name}] goto start`);
  await page.goto('http://localhost:4173/spectrum', { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log(`[${name}] domcontentloaded in ${Date.now() - t0}ms`);
  let ready = false;
  let state;
  let lastRaf = 0;
  const maxSeconds = Number(process.env.DIAG_MAX_SECONDS || 120);
  for (let i = 0; i < maxSeconds; i += 1) {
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
        raf: window.__rafCount,
        renderer,
      };
    });
    if (!state.loading) {
      ready = true;
      break;
    }
    if (i % 10 === 9) {
      console.log(
        `[${name}] t=${Date.now() - t0}ms raf=${state.raf} (+${state.raf - lastRaf}/10s) loader=${state.loaderStyle} renderer=${state.renderer}`,
      );
      lastRaf = state.raf;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log(
    `[${name}] READY=${ready} elapsed=${Date.now() - t0}ms state=${JSON.stringify(state)} errors=${JSON.stringify(errors.slice(0, 5))}`,
  );
} finally {
  await browser.close();
}
