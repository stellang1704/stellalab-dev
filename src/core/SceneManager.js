import * as THREE from 'three';
import { setWebGLInfo, setFps } from './telemetry.js';
import { getBackdropHex, onThemeChange } from './theme.js';
import { cappedDpr } from './viewport.js';

/**
 * Single shared WebGLRenderer for the whole SPA.
 * Linear sRGB working space → ACES Filmic → sRGB output.
 * Routes provide { scene, camera, update(dt, t), resize(w, h) } via setView(),
 * or call setBackdrop() on static routes to paint the theme color without an idle render loop.
 */
export class SceneManager {
  constructor(canvas) {
    THREE.ColorManagement.enabled = true;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(cappedDpr());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true;
    setWebGLInfo(this.renderer);

    this._start = this._last = performance.now() / 1000;
    this.view = null;
    this._looping = false;
    this._backdrop = false;
    this._offBackdropTheme = null;
    this._backdropColor = new THREE.Color();
    this._fpsAcc = 0;
    this._fpsFrames = 0;
    this._frameWaiters = [];

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._dprMedia = null;
    this._watchDpr();
    this.resize();
  }

  _startLoop() {
    if (this._looping) return;
    this._looping = true;
    this._last = performance.now() / 1000;
    this.renderer.setAnimationLoop(() => this._tick());
  }

  _stopLoop() {
    if (!this._looping) return;
    this._looping = false;
    this.renderer.setAnimationLoop(null);
  }

  /** Compiles every shader of the current view before its first draw, so the first frame does not stall. */
  async compileView() {
    const v = this.view;
    if (!v?.scene || !v.camera) return;
    if (typeof this.renderer.compileAsync === 'function') await this.renderer.compileAsync(v.scene, v.camera);
    else this.renderer.compile?.(v.scene, v.camera);
  }

  /** Resolves one animation frame after the current view has rendered; at once when there is nothing to draw. */
  firstFrame() {
    if (!this.view || !this._looping) return Promise.resolve();
    return new Promise((resolve) => this._frameWaiters.push(resolve));
  }

  _flushFrameWaiters() {
    const waiters = this._frameWaiters.splice(0);
    if (waiters.length) requestAnimationFrame(() => waiters.forEach((resolve) => resolve()));
  }

  _clearBackdrop() {
    this._backdrop = false;
    this._offBackdropTheme?.();
    this._offBackdropTheme = null;
  }

  _paintBackdrop(theme) {
    this._backdropColor.setHex(getBackdropHex(theme));
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(this._backdropColor, 1);
    this.renderer.clear();
  }

  _watchDpr() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (this._dprMedia) {
      this._dprMedia.removeEventListener('change', this._onResize);
    }
    const dpr = window.devicePixelRatio || 1;
    this._dprMedia = window.matchMedia(`(resolution: ${dpr}dppx)`);
    this._dprMedia.addEventListener('change', () => {
      this.resize();
      this._watchDpr();
    }, { once: true });
  }

  setView(view) {
    this._clearBackdrop();
    this.view = view;
    this.resize();
    this._startLoop();
  }

  setBackdrop() {
    this.view = null;
    this._stopLoop();
    this._flushFrameWaiters();
    if (!this._backdrop) {
      this._backdrop = true;
      this._offBackdropTheme = onThemeChange((t) => this._paintBackdrop(t));
    }
    this._paintBackdrop();
  }

  /** Stops the render loop while keeping the last rendered frame on screen (e.g. during route exit fade). */
  pause() {
    this._stopLoop();
  }

  clearView() {
    this._clearBackdrop();
    this.view = null;
    this._stopLoop();
    this._flushFrameWaiters();
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
  }

  resize() {
    const el = this.renderer.domElement;
    const w = el.clientWidth || window.innerWidth;
    const h = el.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(cappedDpr());
    this.renderer.setSize(w, h, false);
    const cam = this.view?.camera;
    if (cam?.isPerspectiveCamera) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    this.view?.resize?.(w, h);
    if (this._backdrop) this._paintBackdrop();
  }

  _tick() {
    const now = performance.now() / 1000;
    const dt = Math.min(now - this._last, 0.1);
    this._last = now;
    const t = now - this._start;
    this._fpsAcc += dt;
    this._fpsFrames++;
    if (this._fpsAcc >= 1) {
      setFps(this._fpsFrames / this._fpsAcc, (this._fpsAcc / this._fpsFrames) * 1000);
      this._fpsAcc = 0;
      this._fpsFrames = 0;
    }
    if (!this.view) return;
    this.view.update?.(dt, t);
    this.renderer.setRenderTarget(null);
    if (this.view.render) this.view.render(this.renderer);
    else this.renderer.render(this.view.scene, this.view.camera);
    this._flushFrameWaiters();
  }
}

/** Dispose every geometry/material/texture under an Object3D. */
export function disposeObject(root) {
  root.traverse((o) => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
  });
}
