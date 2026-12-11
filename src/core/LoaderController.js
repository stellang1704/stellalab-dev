import { gsap } from 'gsap';
import { LoadingManager } from 'three';
import { formatProgress, formatStatusText, formatAssetStatus } from './loaderFormatters.js';

/**
 * Named boot stages. Progress inside a stage comes from real work (LoadingManager totals), never from a timer:
 * 'assets' follows loaded/total, 'compile' and 'frame' start when their step starts.
 */
export const BOOT_STAGES = [
  { id: 'assets', status: 'LOADING ASSETS...', from: 0, to: 80 },
  { id: 'compile', status: 'COMPILING GLSL SHADERS...', from: 80, to: 95 },
  { id: 'frame', status: 'RENDERING FIRST FRAME...', from: 95, to: 100 },
];
const ASSETS = BOOT_STAGES[0];
const assetProgress = (loaded, total) => ASSETS.to * (total > 0 ? Math.min(loaded / total, 1) : 0);

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class LoaderController {
  constructor(options = {}) {
    this.overlayEl =
      options.overlayEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader') : null);
    this.statusEl =
      options.statusEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-status') : null);
    this.percentEl =
      options.percentEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-percent') : null);
    this.barFillEl =
      options.barFillEl ??
      (typeof document !== 'undefined' ? document.getElementById('loader-bar-fill') : null);

    this.tweenFadeOut = options.tweenFadeOut ?? null;
    this.tweenFadeIn = options.tweenFadeIn ?? null;

    this.isVisible = true;
    this.isBooting = false;
    /** Set by main.js to the SceneManager hooks; without a WebGL scene both resolve at once (quick path). */
    this.compileScene = options.compileScene ?? (async () => {});
    this.firstFrame = options.firstFrame ?? (async () => {});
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

    const onAsset = (url, loaded, total) => {
      // The manager restarts its count per batch; while booting the bar must never move backwards.
      const pct = assetProgress(loaded, total);
      this.setProgress(this.isBooting ? Math.max(pct, this.currentProgress) : pct, formatAssetStatus(url, loaded, total));
    };
    manager.onStart = onAsset;
    manager.onProgress = onAsset;

    // Every asset loaded is not READY: the shaders are still to compile and the first frame to draw.
    manager.onLoad = () => {
      this.setProgress(Math.max(ASSETS.to, this.currentProgress), '// ASSETS LOADED');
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
   * Displays the loader.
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
   * Hides the loader, fades out via GSAP, and disables pointer events.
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

    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.remove('is-loading');
    }
  }

  /**
   * Tracks a task (e.g. route swap or asset loading) with debounce.
   * With no debounce, the task starts only after the overlay is opaque, so its main-thread work
   * cannot freeze the fade.
   * If task settles before debounceMs, overlay stays hidden.
   * If task exceeds debounceMs, overlay fades in and enforces a minimum visible duration.
   * @template T
   * @param {() => Promise<T>} task
   * @param {string} [label='LOADING...']
   * @param {number} [debounceMs=150]
   * @param {number} [minVisibleMs=420]
   * @returns {Promise<T>}
   */
  async trackTask(task, label = 'LOADING...', debounceMs = 150, minVisibleMs = 420) {
    if (this.isBooting) {
      return await task();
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
      // showPromise is already set only when there is no debounce.
      const result = await Promise.resolve(showPromise).then(() => task());
      taskSettled = true;
      clearTimeout(timer);

      if (overlayShown) {
        if (showPromise) {
          await showPromise;
        }
        // The first frame of a new 3D view compiles shaders; draw it while still covered.
        await this.compileScene();
        await this.firstFrame();
        this.setProgress(100, '// READY');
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
   * Runs the initial boot: assets (real progress), shader compile, first rendered frame, then READY.
   * The overlay stays up for at least minDurationMs so the animation is readable.
   * @param {Promise<void>} bootPromise
   * @param {number} [minDurationMs=1500]
   */
  async runInitialBoot(bootPromise, minDurationMs = 1500, onBeforeHide = null) {
    this.isBooting = true;
    const started = Date.now();
    try {
      const [assets, compile, frame] = BOOT_STAGES;
      this.setProgress(assets.from, assets.status);
      if (bootPromise) await bootPromise;

      this.setProgress(Math.max(compile.from, this.currentProgress), compile.status);
      await this.compileScene();
      this.setProgress(frame.from, frame.status);
      await this.firstFrame();
      this.setProgress(100, '// READY');

      await waitMs(Math.max(60, minDurationMs - (Date.now() - started)));
      if (typeof onBeforeHide === 'function') onBeforeHide();
      await this.hide();
    } finally {
      this.isBooting = false;
    }
  }
}
