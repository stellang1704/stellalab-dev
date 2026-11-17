import './core/telemetry.js'; // must load first to capture console/WebGL errors
import { inject } from '@vercel/analytics';
import './styles.css';
import { SceneManager } from './core/SceneManager.js';
import { Router } from './core/Router.js';
import { LoaderController } from './core/LoaderController.js';

inject();

const loader = new LoaderController();
if (typeof window !== 'undefined') {
  window.__STELLALAB_LOADER__ = loader;
}

const sm = new SceneManager(document.getElementById('gl'));

const router = new Router({
  root: document.getElementById('app'),
  sm,
  loader,
  routes: {
    '/': () => import('./routes/HomeRoute.js'),
    '/lightspace': () => import('./routes/LightspaceRoute.js'),
    '/spatial-imaging': () => import('./routes/SpatialImagingRoute.js'),
    '/robotic-arm': () => import('./routes/RoboticArmRoute.js'),
    '/cgi': () => import('./routes/CgiRoute.js'),
    '/cgi/:slug': () => import('./routes/CgiDetailRoute.js'),
    '/about': () => import('./routes/AboutRoute.js'),
  },
  notFound: () => import('./routes/NotFoundRoute.js'),
});

const LAUNCH_YEAR = 2026;
const copyrightYearEl = document.getElementById('copyright-year');
if (copyrightYearEl) {
  const currentYear = new Date().getFullYear();
  copyrightYearEl.textContent =
    currentYear > LAUNCH_YEAR ? `${LAUNCH_YEAR}\u2013${currentYear}` : `${LAUNCH_YEAR}`;
}

if (typeof window !== 'undefined' && !router.isKnownRoute(window.location.pathname)) {
  loader.isVisible = false;
  loader.renderer?.stop?.();
  if (loader.overlayEl) {
    loader.overlayEl.setAttribute('aria-busy', 'false');
    loader.overlayEl.classList.add('is-hidden');
    loader.overlayEl.style.opacity = '0';
    loader.overlayEl.style.visibility = 'hidden';
    loader.overlayEl.style.pointerEvents = 'none';
  }
  document.body?.classList?.remove('is-loading');
  (async () => {
    try {
      await router.start();
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 350))]);
      }
    } finally {
      document.documentElement?.classList?.remove('is-404-boot');
    }
  })();
} else {
  loader.runInitialBoot(router.start());
}

if (typeof document !== 'undefined') {
  let toastTimer = null;
  document.addEventListener('click', (e) => {
    const hudToggle = e.target.closest('.hud-toggle');
    if (hudToggle) {
      const shell = hudToggle.closest('.hud-shell');
      if (shell) {
        const collapsed = shell.classList.toggle('is-collapsed');
        const label = collapsed ? 'Expand HUD' : 'Minimize HUD';
        hudToggle.setAttribute('aria-expanded', String(!collapsed));
        hudToggle.setAttribute('aria-label', label);
        const tip = hudToggle.querySelector('.hud-toggle-tip');
        if (tip) tip.textContent = label;
      }
      return;
    }

    const sizeTab = e.target.closest('.hud-size-tab');
    if (sizeTab) {
      const size = sizeTab.dataset.hudSize;
      if (size) {
        const shell = sizeTab.closest('.hud-shell');
        if (shell) shell.dataset.hudSize = size;
        sizeTab.closest('.hud-size-tabs')?.querySelectorAll('.hud-size-tab').forEach((btn) => {
          btn.classList.toggle('is-active', btn === sizeTab);
        });
        try { localStorage.setItem('stellalab:hud-size', size); } catch {}
      }
      return;
    }

    const mailLink = e.target.closest('a[href^="mailto:"]');
    if (!mailLink) return;
    const email = mailLink.getAttribute('href').replace(/^mailto:/, '').split('?')[0];
    if (email && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(email).catch(() => {});
    }
    let toast = document.getElementById('copy-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'copy-toast';
      toast.className = 'copy-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = `✓ COPIED ${email.toUpperCase()}`;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  });
}

