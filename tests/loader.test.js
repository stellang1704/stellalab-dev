import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatProgress,
  formatStatusText,
  formatAssetStatus,
} from '../src/core/loaderFormatters.js';
import {
  BOOT_STAGES,
  LoaderController,
} from '../src/core/LoaderController.js';
import { Router } from '../src/core/Router.js';

describe('Seam 2: HUD Progress & Status Formatters', () => {
  it('clamps and formats progress percentages into tabular 2-digit strings with % suffix', () => {
    assert.equal(formatProgress(0), '00%');
    assert.equal(formatProgress(5), '05%');
    assert.equal(formatProgress(42), '42%');
    assert.equal(formatProgress(100), '100%');
    // Clamping
    assert.equal(formatProgress(-10), '00%');
    assert.equal(formatProgress(150), '100%');
    assert.equal(formatProgress(49.6), '50%');
  });

  it('formats HUD status text with uppercase transformation and "// " prefix', () => {
    assert.equal(
      formatStatusText('initializing webgl2 context...'),
      '// INITIALIZING WEBGL2 CONTEXT...'
    );
    assert.equal(
      formatStatusText('// ALREADY PREFIXED'),
      '// ALREADY PREFIXED'
    );
    assert.equal(formatStatusText(''), '// READY');
  });

  it('formats asset URLs and progress into uppercase HUD status text with (loaded/total) counts', () => {
    // Nested paths and query strings
    assert.equal(
      formatAssetStatus('/assets/models/drone.glb?v=1.2.0', 1, 3),
      '// LOADING DRONE.GLB (1/3)'
    );

    // Deeply nested paths with URL encoded spaces
    assert.equal(
      formatAssetStatus('https://cdn.example.com/3d/robot%20arm_v2.gltf', 2, 4),
      '// LOADING ROBOT ARM_V2.GLTF (2/4)'
    );

    // Query strings and hash fragments
    assert.equal(
      formatAssetStatus('/textures/environment_hdr.exr?cache=false#sub', 3, 3),
      '// LOADING ENVIRONMENT_HDR.EXR (3/3)'
    );

    // Blob or data URLs
    assert.equal(
      formatAssetStatus('data:application/octet-stream;base64,AAAA', 1, 1),
      '// LOADING INLINE ASSET (1/1)'
    );

    // Empty or undefined url
    assert.equal(
      formatAssetStatus('', 0, 0),
      '// LOADING ASSETS (0/0)'
    );
  });
});

describe('Seam 3: Boot Choreography & Lifecycle', () => {
  it('exposes the 4 canonical lab initialization stages matching the specification', () => {
    assert.equal(BOOT_STAGES.length, 4);
    assert.equal(BOOT_STAGES[0].status, 'INITIALIZING WEBGL2 RENDERING CONTEXT...');
    assert.equal(BOOT_STAGES[1].status, 'CALIBRATING LINEAR sRGB & ACES FILMIC PIPELINE...');
    assert.equal(BOOT_STAGES[2].status, 'COMPILING GLSL SHADERS & FLOAT-TYPE TARGETS...');
    assert.equal(BOOT_STAGES[3].status, 'MOUNTING SPATIAL SCENE GRAPH — READY');

    assert.equal(BOOT_STAGES[0].progress, 25);
    assert.equal(BOOT_STAGES[1].progress, 50);
    assert.equal(BOOT_STAGES[2].progress, 75);
    assert.equal(BOOT_STAGES[3].progress, 100);
  });

  it('updates telemetry elements and progress bar on setProgress()', () => {
    const statusEl = { textContent: '' };
    const percentEl = { textContent: '' };
    const barFillEl = { style: { width: '' } };
    const overlayEl = { style: { pointerEvents: '', visibility: '' }, classList: { add() {}, remove() {} } };

    const loader = new LoaderController({
      overlayEl,
      statusEl,
      percentEl,
      barFillEl,
    });

    loader.setProgress(42, 'Compiling shaders...');
    assert.equal(percentEl.textContent, '42%');
    assert.equal(barFillEl.style.width, '42%');
    assert.equal(statusEl.textContent, '// COMPILING SHADERS...');
  });

  it('executes runInitialBoot(), steps through stages, and fades the overlay out', async () => {
    const statusHistory = [];
    const percentHistory = [];
    let fadeOutCalled = false;

    const statusEl = {
      set textContent(v) { statusHistory.push(v); },
      get textContent() { return statusHistory[statusHistory.length - 1]; },
    };
    const percentEl = {
      set textContent(v) { percentHistory.push(v); },
      get textContent() { return percentHistory[percentHistory.length - 1]; },
    };
    const barFillEl = { style: { width: '' } };
    const overlayEl = { style: { pointerEvents: 'auto', visibility: 'visible' } };

    const loader = new LoaderController({
      overlayEl,
      statusEl,
      percentEl,
      barFillEl,
      tweenFadeOut: async () => {
        fadeOutCalled = true;
        overlayEl.style.visibility = 'hidden';
        overlayEl.style.pointerEvents = 'none';
      },
    });

    let bootResolved = false;
    const mockBootPromise = new Promise((resolve) => {
      setTimeout(() => {
        bootResolved = true;
        resolve();
      }, 30);
    });

    const startTime = Date.now();
    await loader.runInitialBoot(mockBootPromise, 60);
    const elapsed = Date.now() - startTime;

    assert.ok(bootResolved, 'Boot promise must resolve');
    assert.ok(elapsed >= 55, `Must respect minDurationMs, elapsed was ${elapsed}ms`);
    assert.ok(fadeOutCalled, 'Fade out animation must be executed');
    assert.equal(overlayEl.style.pointerEvents, 'none');

    // Confirm that the sequence included the 4 boot stages
    assert.ok(statusHistory.some((s) => s.includes('WEBGL2')));
    assert.ok(statusHistory.some((s) => s.includes('CALIBRATING LINEAR')));
    assert.ok(statusHistory.some((s) => s.includes('COMPILING GLSL')));
    assert.ok(statusHistory.some((s) => s.includes('READY')));
    assert.equal(percentHistory[percentHistory.length - 1], '100%');
  });
});

describe('Seam 4: Debounced Route Transitions & Task Tracking', () => {
  it('keeps overlay hidden when task settles before debounce threshold (<150ms)', async () => {
    let showCalled = false;
    const overlayAttrs = {};
    const overlayEl = {
      style: { pointerEvents: 'none', visibility: 'hidden' },
      setAttribute(k, v) { overlayAttrs[k] = v; },
      getAttribute(k) { return overlayAttrs[k]; },
    };

    const loader = new LoaderController({
      overlayEl,
      tweenFadeIn: async () => { showCalled = true; },
    });
    loader.isVisible = false;
    loader.overlayEl.setAttribute('aria-busy', 'false');

    const fastTask = new Promise((resolve) => setTimeout(() => resolve('FAST_OK'), 30));

    const result = await loader.trackTask(() => fastTask, 'Navigating route', 100, 200);

    assert.equal(result, 'FAST_OK');
    assert.equal(showCalled, false, 'show() should not have been called for fast task');
    assert.equal(loader.isVisible, false);
    assert.equal(overlayAttrs['aria-busy'], 'false');
  });

  it('fades in overlay and enforces min visible duration when task exceeds debounce threshold', async () => {
    let showCalled = false;
    let hideCalled = false;
    const overlayAttrs = {};
    const overlayEl = {
      style: { pointerEvents: 'none', visibility: 'hidden' },
      setAttribute(k, v) { overlayAttrs[k] = v; },
      getAttribute(k) { return overlayAttrs[k]; },
    };

    const loader = new LoaderController({
      overlayEl,
      tweenFadeIn: async () => {
        showCalled = true;
        overlayEl.style.visibility = 'visible';
      },
      tweenFadeOut: async () => {
        hideCalled = true;
        overlayEl.style.visibility = 'hidden';
      },
    });
    loader.isVisible = false;
    loader.overlayEl.setAttribute('aria-busy', 'false');

    // Task resolves at 70ms, debounce is 30ms, minVisible is 120ms
    const slowTask = () => new Promise((resolve) => {
      setTimeout(() => {
        resolve('SLOW_OK');
      }, 70);
    });

    const start = Date.now();
    const result = await loader.trackTask(slowTask, 'Loading 3D scene', 30, 120);
    const totalElapsed = Date.now() - start;

    assert.equal(result, 'SLOW_OK');
    assert.equal(showCalled, true, 'Overlay should have faded in');
    assert.equal(hideCalled, true, 'Overlay should have faded out');
    assert.equal(loader.isVisible, false);
    assert.equal(overlayAttrs['aria-busy'], 'false');
    assert.ok(totalElapsed >= 135, `Total duration ${totalElapsed}ms should respect debounce + minVisible (150ms)`);
  });

  it('handles and rethrows task errors while cleaning up overlay visibility and aria-busy', async () => {
    const overlayAttrs = {};
    const overlayEl = {
      style: { pointerEvents: 'none', visibility: 'hidden' },
      setAttribute(k, v) { overlayAttrs[k] = v; },
      getAttribute(k) { return overlayAttrs[k]; },
    };

    const loader = new LoaderController({
      overlayEl,
      tweenFadeIn: async () => { overlayEl.style.visibility = 'visible'; },
      tweenFadeOut: async () => { overlayEl.style.visibility = 'hidden'; },
    });
    loader.isVisible = false;

    const failingTask = () => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('ASSET_LOAD_FAILED')), 50);
    });

    await assert.rejects(
      async () => {
        await loader.trackTask(failingTask, 'Faulty load', 20, 60);
      },
      { message: 'ASSET_LOAD_FAILED' }
    );

    assert.equal(loader.isVisible, false);
    assert.equal(overlayAttrs['aria-busy'], 'false');
  });
});

describe('Seam 4b: Transition stalls stay behind the overlay', () => {
  it('starts an immediate task after the overlay is shown and hides it after the next render', async () => {
    const events = [];
    const loader = new LoaderController({
      overlayEl: { style: {}, setAttribute() {} },
      tweenFadeIn: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        events.push('covered');
      },
      tweenFadeOut: async () => events.push('hidden'),
    });
    globalThis.requestAnimationFrame = (callback) => {
      events.push('frame');
      setImmediate(callback);
    };
    try {
      await loader.trackTask(async () => events.push('task'), 'Loading 3D scene', 0, 0);
    } finally {
      delete globalThis.requestAnimationFrame;
    }
    assert.deepEqual(events, ['covered', 'task', 'frame', 'frame', 'hidden']);
  });
});

describe('Seam 5: Shared LoadingManager & Asset Progress Wiring', () => {
  it('binds LoadingManager callbacks and updates HUD status and progress', () => {
    let currentStatus = '';
    let currentProgress = '';
    const statusEl = { set textContent(v) { currentStatus = v; }, get textContent() { return currentStatus; } };
    const percentEl = { set textContent(v) { currentProgress = v; }, get textContent() { return currentProgress; } };
    const barFillEl = { style: { width: '' } };

    const loader = new LoaderController({
      statusEl,
      percentEl,
      barFillEl,
    });

    const manager = loader.loadingManager;
    assert.ok(manager, 'loadingManager must be defined');
    assert.equal(typeof manager.onStart, 'function');
    assert.equal(typeof manager.onProgress, 'function');
    assert.equal(typeof manager.onLoad, 'function');
    assert.equal(typeof manager.onError, 'function');

    // Simulate asset download start
    manager.onStart('/assets/models/p1_scene.glb?token=123', 0, 4);
    assert.equal(currentStatus, '// LOADING P1_SCENE.GLB (0/4)');
    assert.equal(currentProgress, '00%');

    // Simulate progress 2 of 4
    manager.onProgress('/assets/textures/lightmap_uv1.exr', 2, 4);
    assert.equal(currentStatus, '// LOADING LIGHTMAP_UV1.EXR (2/4)');
    assert.equal(currentProgress, '50%');

    // Simulate progress 4 of 4
    manager.onProgress('/assets/textures/normal.png', 4, 4);
    assert.equal(currentStatus, '// LOADING NORMAL.PNG (4/4)');
    assert.equal(currentProgress, '100%');

    // Simulate onLoad
    manager.onLoad();
    assert.equal(currentStatus, '// ASSETS LOADED — READY');
    assert.equal(currentProgress, '100%');

    // Simulate onError
    manager.onError('/missing.glb');
    assert.ok(currentStatus.includes('ERROR LOADING'));
  });
});

describe('Seam 6: Router Lifecycle & Context Injection', () => {
  it('passes loader and loadingManager into route mount(ctx)', async () => {
    let receivedCtx = null;
    const mockRoute = {
      id: 'test-route',
      title: 'Test',
      mount: async (ctx) => {
        receivedCtx = ctx;
      },
      unmount: () => {},
    };

    const loader = new LoaderController({
    });

    const root = { innerHTML: '', style: {} };
    const sm = { clearView() {} };

    const router = new Router({
      root,
      sm,
      loader,
      routes: {
        '/test': () => Promise.resolve({ default: mockRoute }),
      },
      notFound: () => Promise.resolve({ default: mockRoute }),
    });

    await router._swap('/test');

    assert.ok(receivedCtx, 'mount ctx should be passed');
    assert.equal(receivedCtx.loader, loader);
    assert.equal(receivedCtx.loadingManager, loader.loadingManager);
  });
});
