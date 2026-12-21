import { test, expect } from '@playwright/test';
import { ROUTE_MANIFEST } from '../src/core/routeManifest.js';
import { CGI_PROJECTS } from '../src/data/cgiProjects.js';

// One unknown URL exercises the 404 view in addition to the canonical routes.
const UNKNOWN_ROUTE = '/__unknown-route__';

// Derived from the canonical Route Manifest and CGI project data so the list cannot drift.
const ROUTES = [
  ...ROUTE_MANIFEST.map(({ path, id }) => ({ path, id })),
  ...CGI_PROJECTS.map(({ slug }) => ({ path: `/cgi/${slug}`, id: 'cgi-detail' })),
  { path: UNKNOWN_ROUTE, id: 'not-found' },
];

// Simulated low-end profile from docs/specs/e2e-cross-platform-test-suite.md: 4x CPU slowdown and Fast 4G network.
const CPU_THROTTLE_RATE = 4;
const NETWORK_CONDITIONS = {
  offline: false,
  latency: 150,
  downloadThroughput: 1_179_648, // ~9 Mbps in bytes/s
  uploadThroughput: 393_216, // ~3 Mbps in bytes/s
};
const READY_TIMEOUT_MS = 1_500_000;

// Metrics are report-only; the generous budget lets slow software-GL cells reach READY without a runner timeout.
test.setTimeout(1_800_000);

for (const { path, id } of ROUTES) {
  test(`${path} records low-end time-to-READY and transferred MB`, async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', NETWORK_CONDITIONS);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    const requestUrls = new Map();
    let transferredBytes = 0;
    let transferredRequests = 0;
    cdp.on('Network.requestWillBeSent', (event) => requestUrls.set(event.requestId, event.request.url));
    cdp.on('Network.loadingFinished', (event) => {
      const url = requestUrls.get(event.requestId);
      if (!url || url.startsWith('data:')) return;
      transferredBytes += event.encodedDataLength;
      transferredRequests += 1;
    });

    const startedAt = Date.now();
    await page.goto(path);
    await page.waitForFunction(
      (routeId) => !document.body.classList.contains('is-loading') && document.body.dataset.route === routeId,
      id,
      { timeout: READY_TIMEOUT_MS },
    );
    const readyMs = Date.now() - startedAt;
    const transferredMB = transferredBytes / 1_048_576;

    const metric = `${path}: time-to-READY ${(readyMs / 1000).toFixed(1)} s, transferred ${transferredMB.toFixed(2)} MB (${transferredRequests} requests)`;
    test.info().annotations.push({ type: 'low-end', description: metric });
    console.log(`[low-end] ${metric}`);

    await expect(page.locator('#app')).not.toBeEmpty();
  });
}
