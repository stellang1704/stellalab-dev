import './core/telemetry.js'; // must load first to capture console/WebGL errors
import { inject } from '@vercel/analytics';
import './styles.css';
import { SceneManager } from './core/SceneManager.js';
import { Router } from './core/Router.js';
import { LoaderController } from './core/LoaderController.js';
import { syncThemeToggleUI, toggleTheme } from './core/theme.js';
import { setHudCollapsed } from './core/ui.js';

inject();

const loader = new LoaderController();
if (typeof window !== 'undefined') {
  window.__STELLALAB_LOADER__ = loader;
}

function createSceneManager(canvas) {
  try {
    return new SceneManager(canvas);
  } catch (err) {
    // No WebGL: text pages still work, 3D routes explain why they cannot render.
    console.warn('WebGL is unavailable:', err);
    return { renderer: null, setView() {}, clearView() {} };
  }
}

const sm = createSceneManager(document.getElementById('gl'));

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
  // index.html hides unknown paths before first paint; the router's verdict wins.
  document.documentElement?.classList?.remove('is-404-boot');
  loader.runInitialBoot(router.start(), undefined, () => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    router.current?.onReveal?.(reducedMotion);
  });
}

if (typeof document !== 'undefined') {
  syncThemeToggleUI();
  let toastTimer = null;
  const setNavOpen = (open) => {
    const header = document.querySelector('header.nav');
    const toggle = document.getElementById('nav-toggle');
    if (!header || !toggle) return;
    header.classList.toggle('is-open', Boolean(open));
    toggle.setAttribute('aria-expanded', String(Boolean(open)));
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setNavOpen(false);
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('#nav-toggle')) {
      const header = document.querySelector('header.nav');
      setNavOpen(!header?.classList.contains('is-open'));
      return;
    }

    if (e.target.closest('header.nav a[data-link]') || !e.target.closest('header.nav')) {
      setNavOpen(false);
    }

    if (e.target.closest('#theme-toggle')) {
      toggleTheme();
      return;
    }

    const hudToggle = e.target.closest('.hud-toggle');
    if (hudToggle) {
      const shell = hudToggle.closest('.hud-shell');
      if (shell) {
        setHudCollapsed(shell, !shell.classList.contains('is-collapsed'));
        window.dispatchEvent(new Event('resize'));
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

