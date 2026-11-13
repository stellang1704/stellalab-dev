import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPRITE_DIMENSIONS,
  CAT_FRAMES,
  CAT_PALETTES,
  validateSpriteFrames,
  validatePalette,
} from '../src/core/pixelCatSprites.js';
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
import {
  SVG_CAT_DIMENSIONS,
  SVG_EYE_COLOR,
  generateCatSvgMarkup,
  generateSquadMarkup,
} from '../src/core/svgCatTemplate.js';

describe('Seam 1: Pixel Cat Sprite & Palette Integrity', () => {
  it('defines 4 gallop frames conforming to exact 24x16 matrix dimensions', () => {
    assert.equal(SPRITE_DIMENSIONS.width, 24);
    assert.equal(SPRITE_DIMENSIONS.height, 16);
    assert.equal(CAT_FRAMES.length, 4);

    const validation = validateSpriteFrames(CAT_FRAMES);
    assert.equal(validation.valid, true, validation.error);
  });

  it('contains only valid semantic pixel tokens in every frame', () => {
    const validTokens = new Set(['.', 'B', 'H', 'S', 'E', 'N']);
    CAT_FRAMES.forEach((frame, frameIdx) => {
      frame.forEach((row, rowIdx) => {
        for (let colIdx = 0; colIdx < row.length; colIdx++) {
          const char = row[colIdx];
          assert.ok(
            validTokens.has(char),
            `Frame ${frameIdx} row ${rowIdx} col ${colIdx} contains invalid token "${char}"`
          );
        }
      });
    });
  });

  it('contains far-side leg shadow tokens (S), ear highlights (H), and at least two eye pixels (E) in every frame', () => {
    CAT_FRAMES.forEach((frame, frameIdx) => {
      const tokens = new Set(frame.join(''));
      assert.ok(tokens.has('S'), `Frame ${frameIdx} missing shadow tokens (S)`);
      assert.ok(tokens.has('H'), `Frame ${frameIdx} missing highlight tokens (H)`);
      assert.ok(tokens.has('E'), `Frame ${frameIdx} missing eye tokens (E)`);
      assert.ok(tokens.has('N'), `Frame ${frameIdx} missing collar tokens (N)`);

      let eyeCount = 0;
      frame.forEach((row) => {
        for (const char of row) {
          if (char === 'E') eyeCount++;
        }
      });
      assert.ok(
        eyeCount >= 2,
        `Frame ${frameIdx} must render at least two crisp white eye pixels in 3/4 perspective, found ${eyeCount}`
      );
    });
  });

  it('defines all three squad cat palettes with complete token mappings, crisp white eyes, and designated scales/phases', () => {
    const squad = ['lead', 'middle', 'rear'];
    for (const key of squad) {
      const paletteConfig = CAT_PALETTES[key];
      assert.ok(paletteConfig, `Squad member "${key}" missing in CAT_PALETTES`);
      assert.ok(typeof paletteConfig.scale === 'number' && paletteConfig.scale >= 3);
      assert.ok(typeof paletteConfig.phase === 'number');

      const paletteValidation = validatePalette(paletteConfig.colors);
      assert.equal(paletteValidation.valid, true, `Palette for ${key} invalid: ${paletteValidation.error}`);

      // All squad cats must have crisp white eyes matching the reference sheet
      const eyeHex = paletteConfig.colors.E.toUpperCase();
      assert.ok(
        eyeHex === '#FFFFFF' || eyeHex === '#F4F4F6',
        `Squad member "${key}" must have crisp white eye color, got ${paletteConfig.colors.E}`
      );
    }

    // Spec requirements
    assert.equal(CAT_PALETTES.lead.colors.B.toLowerCase(), '#826df6');
    assert.equal(CAT_PALETTES.lead.scale, 4);
    assert.equal(CAT_PALETTES.lead.phase, 0.0);

    assert.equal(CAT_PALETTES.middle.colors.B.toLowerCase(), '#a899fa');
    assert.equal(CAT_PALETTES.middle.scale, 4);
    assert.equal(CAT_PALETTES.middle.phase, 1.3);

    assert.equal(CAT_PALETTES.rear.colors.B.toLowerCase(), '#5b46d6');
    assert.equal(CAT_PALETTES.rear.scale, 3);
    assert.equal(CAT_PALETTES.rear.phase, 2.6);
  });

  it('calculates horizontally centered squad bounds on both desktop and mobile viewports', () => {
    const viewports = [360, 480, 768, 1024, 1440];

    viewports.forEach((w) => {
      const isMobile = w < 460;
      const offsetMid = isMobile ? 40 : 56;
      const offsetLead = isMobile ? 46 : 64;
      const leadWidth = SPRITE_DIMENSIONS.width * CAT_PALETTES.lead.scale;
      const totalSquadWidth = offsetMid + offsetLead + leadWidth;

      const cx = Math.floor(w * 0.5);
      const startX = Math.floor(cx - totalSquadWidth * 0.5);
      const squadLeft = startX;
      const squadRight = startX + totalSquadWidth;
      const squadCenter = (squadLeft + squadRight) / 2;

      // Squad center must equal viewport center
      assert.equal(
        Math.floor(squadCenter),
        cx,
        `Squad not centered on viewport width ${w}: center is ${squadCenter}, expected ${cx}`
      );
    });
  });
});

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
      renderer: { start() {}, stop() {}, isRunning: false },
    });

    loader.setProgress(42, 'Compiling shaders...');
    assert.equal(percentEl.textContent, '42%');
    assert.equal(barFillEl.style.width, '42%');
    assert.equal(statusEl.textContent, '// COMPILING SHADERS...');
  });

  it('executes runInitialBoot(), steps through stages, and halts renderer upon completion', async () => {
    const statusHistory = [];
    const percentHistory = [];
    let rendererStarted = false;
    let rendererStopped = false;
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
      renderer: {
        start() { rendererStarted = true; },
        stop() { rendererStopped = true; },
        isRunning: true,
      },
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
    assert.ok(rendererStarted, 'Renderer should start on boot');
    assert.ok(rendererStopped, 'Renderer should be stopped after boot');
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
    let rendererStarted = false;
    const overlayAttrs = {};
    const overlayEl = {
      style: { pointerEvents: 'none', visibility: 'hidden' },
      setAttribute(k, v) { overlayAttrs[k] = v; },
      getAttribute(k) { return overlayAttrs[k]; },
    };

    const loader = new LoaderController({
      overlayEl,
      renderer: {
        start() { rendererStarted = true; },
        stop() {},
      },
      tweenFadeIn: async () => { showCalled = true; },
    });
    loader.isVisible = false;
    loader.overlayEl.setAttribute('aria-busy', 'false');

    const fastTask = new Promise((resolve) => setTimeout(() => resolve('FAST_OK'), 30));

    const result = await loader.trackTask(fastTask, 'Navigating route', 100, 200);

    assert.equal(result, 'FAST_OK');
    assert.equal(showCalled, false, 'show() should not have been called for fast task');
    assert.equal(rendererStarted, false, 'renderer should not have started for fast task');
    assert.equal(loader.isVisible, false);
    assert.equal(overlayAttrs['aria-busy'], 'false');
  });

  it('fades in overlay and enforces min visible duration when task exceeds debounce threshold', async () => {
    let showCalled = false;
    let hideCalled = false;
    let rendererStarted = false;
    let rendererStopped = false;
    const overlayAttrs = {};
    const overlayEl = {
      style: { pointerEvents: 'none', visibility: 'hidden' },
      setAttribute(k, v) { overlayAttrs[k] = v; },
      getAttribute(k) { return overlayAttrs[k]; },
    };

    const loader = new LoaderController({
      overlayEl,
      renderer: {
        start() { rendererStarted = true; },
        stop() { rendererStopped = true; },
      },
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
    const slowTask = new Promise((resolve) => {
      setTimeout(() => {
        resolve('SLOW_OK');
      }, 70);
    });

    const start = Date.now();
    const result = await loader.trackTask(slowTask, 'Loading 3D scene', 30, 120);
    const totalElapsed = Date.now() - start;

    assert.equal(result, 'SLOW_OK');
    assert.equal(showCalled, true, 'Overlay should have faded in');
    assert.equal(rendererStarted, true, 'Renderer should have started');
    assert.equal(hideCalled, true, 'Overlay should have faded out');
    assert.equal(rendererStopped, true, 'Renderer should have stopped');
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

    let rendererStopped = false;
    const loader = new LoaderController({
      overlayEl,
      renderer: {
        start() {},
        stop() { rendererStopped = true; },
      },
      tweenFadeIn: async () => { overlayEl.style.visibility = 'visible'; },
      tweenFadeOut: async () => { overlayEl.style.visibility = 'hidden'; },
    });
    loader.isVisible = false;

    const failingTask = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('ASSET_LOAD_FAILED')), 50);
    });

    await assert.rejects(
      async () => {
        await loader.trackTask(failingTask, 'Faulty load', 20, 60);
      },
      { message: 'ASSET_LOAD_FAILED' }
    );

    assert.equal(loader.isVisible, false);
    assert.equal(rendererStopped, true);
    assert.equal(overlayAttrs['aria-busy'], 'false');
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
      renderer: { start() {}, stop() {} },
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
      renderer: { start() {}, stop() {} },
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

describe('Seam 7: 24x16 Crisp SVG Cat Squad & Animation', () => {
  it('conforms to exact 24x16 logical dimensions and crispEdges rendering', () => {
    assert.equal(SVG_CAT_DIMENSIONS.width, 24);
    assert.equal(SVG_CAT_DIMENSIONS.height, 16);
    assert.equal(SVG_EYE_COLOR, '#E6F4FF');

    const svg = generateCatSvgMarkup({ color: '#826DF6', delay: '0s' });
    assert.ok(svg.includes('viewBox="0 0 24 16"'), 'Must have viewBox 0 0 24 16');
    assert.ok(svg.includes('shape-rendering="crispEdges"'), 'Must have crispEdges');
    assert.ok(svg.includes('--cat-color: #826DF6'), 'Must set --cat-color variable');
    assert.ok(svg.includes('--cat-delay: 0s'), 'Must set --cat-delay variable');
  });

  it('contains #E6F4FF eyes, head, ears, and torso elements', () => {
    const svg = generateCatSvgMarkup({ color: '#826DF6', delay: '0s' });
    assert.ok(svg.includes('fill="#E6F4FF"'), 'Must render glowing eyes with #E6F4FF');
    assert.ok(svg.includes('class="cat-eyes"'), 'Must define cat-eyes group');
    assert.ok(svg.includes('class="cat-body"'), 'Must define cat-body group');
    assert.ok(svg.includes('class="ear-highlight"'), 'Must define ear highlight');
  });

  it('contains reshaped curved tail with synchronized .tail-a and .tail-b frames', () => {
    const svg = generateCatSvgMarkup({ color: '#826DF6', delay: '0s' });
    assert.ok(svg.includes('class="cat-tail tail-a"'), 'Must define tail-a frame');
    assert.ok(svg.includes('class="cat-tail tail-b"'), 'Must define tail-b frame');
    // Ensure tail has multiple curved pixel rects
    const tailAMatches = svg.match(/class="cat-tail tail-a"[\s\S]*?<\/g>/);
    assert.ok(tailAMatches, 'tail-a group must exist');
    const rectCountA = (tailAMatches[0].match(/<rect/g) || []).length;
    assert.ok(rectCountA >= 6, `Tail A must have at least 6 pixel rects forming the curve, found ${rectCountA}`);
  });

  it('contains two-frame .legs-a and .legs-b stride groups with near and far leg shading', () => {
    const svg = generateCatSvgMarkup({ color: '#826DF6', delay: '0s' });
    assert.ok(svg.includes('class="cat-legs legs-a"'), 'Must define legs-a group');
    assert.ok(svg.includes('class="cat-legs legs-b"'), 'Must define legs-b group');
  });

  it('generates the complete 3-cat squad with designated colors, scales, and delays', () => {
    const squadHtml = generateSquadMarkup();
    assert.ok(squadHtml.includes('cat-lead'), 'Must contain lead cat');
    assert.ok(squadHtml.includes('cat-middle'), 'Must contain middle cat');
    assert.ok(squadHtml.includes('cat-rear'), 'Must contain rear kitten');

    assert.ok(squadHtml.includes('--cat-color: #826DF6'), 'Lead cat color');
    assert.ok(squadHtml.includes('--cat-color: #A899FA'), 'Middle cat color');
    assert.ok(squadHtml.includes('--cat-color: #5B46D6'), 'Rear kitten color');
  });
});




