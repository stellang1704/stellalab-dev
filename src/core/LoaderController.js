import { gsap } from 'gsap';
import { LoadingManager } from 'three';
import { formatProgress, formatStatusText, formatAssetStatus } from './loaderFormatters.js';
import { PixelCatRenderer } from './PixelCatRenderer.js';

export const BOOT_STAGES = [
  { status: 'INITIALIZING WEBGL2 RENDERING CONTEXT...', progress: 25 },
  { status: 'CALIBRATING LINEAR sRGB & ACES FILMIC PIPELINE...', progress: 50 },
  { status: 'COMPILING GLSL SHADERS & FLOAT-TYPE TARGETS...', progress: 75 },
  { status: 'MOUNTING SPATIAL SCENE GRAPH — READY', progress: 100 },
];

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class LoaderController {
  constructor(options = {}) {
    this.overlayEl =
      options.overlayEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader') : null);
    this.canvasEl =
      options.canvasEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-canvas') : null);
    this.statusEl =
      options.statusEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-status') : null);
    this.percentEl =
      options.percentEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-percent') : null);
    this.barFillEl =
      options.barFillEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-bar-fill') : null);

    if (options.renderer !== undefined) {
      this.renderer = options.renderer;
    } else if (this.canvasEl && typeof document !== 'undefined') {
      this.renderer = new PixelCatRenderer(this.canvasEl);
    } else {
      this.renderer = null;
    }

    this.tweenFadeOut = options.tweenFadeOut ?? null;
    this.tweenFadeIn = options.tweenFadeIn ?? null;

    this.isVisible = true;
    this.isBooting = false;
    this.currentProgress = 0;
    this.currentStatus = '';

    if (options.loadingManager !== undefined) {
      this.loadingManager = options.loadingManager;
    } else {
      this.loadingManager = new LoadingManager();
    }
    this._bindLoadingManager(this.loadingManager);
  }

  /**
   * Binds Three.js LoadingManager lifecycle callbacks to the HUD.
   * @param {LoadingManager} manager
   */
  _bindLoadingManager(manager) {
    if (!manager) return;

    manager.onStart = (url, loaded, total) => {
      const pct = total > 0 ? (loaded / total) * 100 : 0;
      const status = formatAssetStatus(url, loaded, total);
      this.setProgress(pct, status);
    };

    manager.onProgress = (url, loaded, total) => {
      const pct = total > 0 ? (loaded / total) * 100 : 0;
      const status = formatAssetStatus(url, loaded, total);
      this.setProgress(pct, status);
    };

    manager.onLoad = () => {
      this.setProgress(100, '// ASSETS LOADED — READY');
    };

    manager.onError = (url) => {
      this.setProgress(this.currentProgress, `// ERROR LOADING ${url}`);
    };
  }

  /**
   * Updates HUD progress percentage, status text, and the progress bar width.
   * @param {number|string} pct
   * @param {string} [statusText]
   */
  setProgress(pct, statusText) {
    const formattedPct = formatProgress(pct);
    this.currentProgress = pct;

    if (this.percentEl) {
      this.percentEl.textContent = formattedPct;
    }
    if (this.barFillEl) {
      this.barFillEl.style.width = formattedPct;
    }

    if (statusText !== undefined) {
      const formattedStatus = formatStatusText(statusText);
      this.currentStatus = formattedStatus;
      if (this.statusEl) {
        this.statusEl.textContent = formattedStatus;
      }
    }
  }

  /**
   * Displays the loader and resumes canvas rendering.
   * @param {string} [statusText]
   * @param {number} [pct]
   */
  async show(statusText, pct = 0) {
    this.isVisible = true;
    if (typeof document !== 'undefined') {
      document.documentElement?.classList?.remove('is-404-boot');
      document.body?.classList?.add('is-loading');
    }
    if (this.overlayEl && typeof this.overlayEl.setAttribute === 'function') {
      this.overlayEl.setAttribute('aria-busy', 'true');
    }
    if (this.overlayEl?.classList?.remove) {
      this.overlayEl.classList.remove('is-hidden');
    }
    if (this.renderer && typeof this.renderer.start === 'function') {
      this.renderer.start();
    }

    if (statusText !== undefined || pct !== undefined) {
      this.setProgress(pct, statusText);
    }

    if (this.overlayEl) {
      if (this.overlayEl.style.display === 'none') {
        this.overlayEl.style.display = '';
      }
      this.overlayEl.style.pointerEvents = 'auto';
      if (typeof this.tweenFadeIn === 'function') {
        await this.tweenFadeIn(this.overlayEl);
      } else if (typeof gsap !== 'undefined') {
        await gsap.to(this.overlayEl, {
          autoAlpha: 1,
          duration: 0.25,
          ease: 'power2.out',
        });
      } else {
        this.overlayEl.style.visibility = 'visible';
      }
    }
  }

  /**
   * Hides the loader, fades out via GSAP, disables pointer events, and stops canvas loop.
   */
  async hide() {
    this.isVisible = false;
    if (this.overlayEl) {
      if (typeof this.overlayEl.setAttribute === 'function') {
        this.overlayEl.setAttribute('aria-busy', 'false');
      }
      if (this.overlayEl?.classList?.add) {
        this.overlayEl.classList.add('is-hidden');
      }
      this.overlayEl.style.pointerEvents = 'none';

      if (typeof this.tweenFadeOut === 'function') {
        await this.tweenFadeOut(this.overlayEl);
      } else if (typeof gsap !== 'undefined') {
        await gsap.to(this.overlayEl, {
          autoAlpha: 0,
          duration: 0.42,
          ease: 'power2.inOut',
        });
      } else {
        this.overlayEl.style.visibility = 'hidden';
      }
    }

    if (this.renderer && typeof this.renderer.stop === 'function') {
      this.renderer.stop();
    }

    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.remove('is-loading');
    }
  }

  /**
   * Tracks a task (e.g. route swap or asset loading) with debounce.
   * If task settles before debounceMs, overlay stays hidden.
   * If task exceeds debounceMs, overlay fades in and enforces a minimum visible duration.
   * @template T
   * @param {Promise<T>} taskPromise
   * @param {string} [label='LOADING...']
   * @param {number} [debounceMs=150]
   * @param {number} [minVisibleMs=420]
   * @returns {Promise<T>}
   */
  async trackTask(taskPromise, label = 'LOADING...', debounceMs = 150, minVisibleMs = 420) {
    if (this.isBooting) {
      return await taskPromise;
    }

    let taskSettled = false;
    let overlayShown = false;
    let showStartTime = 0;
    let showPromise = null;

    let timer = null;
    if (debounceMs <= 0) {
      overlayShown = true;
      showStartTime = Date.now();
      showPromise = this.show(label, 0);
    } else {
      timer = setTimeout(() => {
        if (!taskSettled) {
          overlayShown = true;
          showStartTime = Date.now();
          showPromise = this.show(label, 0);
        }
      }, debounceMs);
    }

    try {
      const result = await taskPromise;
      taskSettled = true;
      clearTimeout(timer);

      if (overlayShown) {
        if (showPromise) {
          await showPromise;
        }
        const elapsed = Date.now() - showStartTime;
        const remaining = Math.max(0, minVisibleMs - elapsed);
        if (remaining > 0) {
          await waitMs(remaining);
        }
        await this.hide();
      }
      return result;
    } catch (err) {
      taskSettled = true;
      clearTimeout(timer);

      if (overlayShown) {
        if (showPromise) {
          try {
            await showPromise;
          } catch {}
        }
        const elapsed = Date.now() - showStartTime;
        const remaining = Math.max(0, minVisibleMs - elapsed);
        if (remaining > 0) {
          await waitMs(remaining);
        }
        await this.hide();
      }
      throw err;
    }
  }

  /**
   * Runs the initial boot sequence across the 4 initialization stages
   * while awaiting the initial route mount promise.
   * @param {Promise<void>} bootPromise
   * @param {number} [minDurationMs=1500]
   */
  async runInitialBoot(bootPromise, minDurationMs = 1500, onBeforeHide = null) {
    this.isBooting = true;
    try {
      if (this.renderer && typeof this.renderer.start === 'function') {
        this.renderer.start();
      }

      const stageDuration = minDurationMs / BOOT_STAGES.length;

      // Execute the 4 staged status updates with timing
      for (let i = 0; i < BOOT_STAGES.length; i++) {
        const stage = BOOT_STAGES[i];
        this.setProgress(stage.progress, stage.status);
        await waitMs(stageDuration);
      }

      // Await boot promise if it takes longer than the staged timeline
      if (bootPromise) {
        await bootPromise;
      }

      // Brief dwell on complete state before transition
      await waitMs(60);
      if (typeof onBeforeHide === 'function') onBeforeHide();
      await this.hide();
    } finally {
      this.isBooting = false;
    }
  }
}
