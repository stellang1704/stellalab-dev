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
} from '../src/core/loaderFormatters.js';
import {
  BOOT_STAGES,
  LoaderController,
} from '../src/core/LoaderController.js';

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

