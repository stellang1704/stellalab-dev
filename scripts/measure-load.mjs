// Measures first-load transfer per route from the real network requests, and the time until the loader reports READY.
// Usage: node scripts/measure-load.mjs [--url http://localhost:4173] [--routes /spectrum,/spatial-imaging,/robotic-arm] [--json]
// Needs `npm run build && npm run preview` running, and Edge or Chrome (EDGE_PATH overrides the browser path).
// Time to READY on software GL (headless, no GPU) is dominated by shader compile: judge timing on a real GPU, bytes anywhere.
import { chromium } from 'playwright-core';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const base = arg('url', 'http://localhost:4173');
const routes = arg('routes', '/spectrum,/spatial-imaging,/robotic-arm').split(',');
const executablePath = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const MB = (n) => (n / 1048576).toFixed(2);

export async function measureRoute(browser, route) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const urls = new Map();
  const files = [];
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => {
    const url = urls.get(e.requestId);
    if (url && !url.startsWith('data:')) files.push({ url: url.replace(base, ''), bytes: e.encodedDataLength });
  });
  const t0 = Date.now();
  await page.goto(base + route);
  await page.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 280000 });
  const readyMs = Date.now() - t0;
  await page.close();
  files.sort((a, b) => b.bytes - a.bytes);
  return { route, totalBytes: files.reduce((s, f) => s + f.bytes, 0), requests: files.length, readyMs, files };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-extensions', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const results = [];
  for (const route of routes) results.push(await measureRoute(browser, route));
  await browser.close();
  if (process.argv.includes('--json')) console.log(JSON.stringify(results.map(({ files, ...r }) => ({ ...r, top: files.slice(0, 8) })), null, 1));
  else for (const r of results) {
    console.log(`${r.route}: ${MB(r.totalBytes)} MB in ${r.requests} requests, READY after ${(r.readyMs / 1000).toFixed(1)} s`);
    for (const f of r.files.slice(0, 6)) console.log(`   ${MB(f.bytes).padStart(6)} MB  ${f.url}`);
  }
}
