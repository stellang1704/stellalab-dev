import { gsap } from 'gsap';
import { setCurrentRoute } from './telemetry.js';
import { isCompactOrPortrait, setHudCollapsed } from './ui.js';
import { getCgiProjectBySlug } from '../data/cgiProjects.js';
import { renderRouteErrorMarkup } from './notFoundView.js';

const ROUTE_LABELS = {
  '/': 'HOME',
  '/lightspace': 'LIGHTSPACE',
  '/spatial-imaging': 'SPATIAL IMAGING',
  '/robotic-arm': 'ROBOTIC ARM',
  '/cgi': 'CGI',
  '/about': 'ABOUT',
};

const ROUTE_TITLES = {
  '/': 'stellalab.dev',
  '/lightspace': 'Lightspace',
  '/spatial-imaging': 'Spatial Imaging',
  '/robotic-arm': 'Robotic Arm',
  '/cgi': 'CGI',
  '/about': 'About',
};

const HUD_ROUTE_IDS = new Set(['lightspace', 'spatial-imaging', 'robotic-arm']);

function formatDocumentTitle(pageTitle) {
  return !pageTitle || pageTitle === 'stellalab.dev' ? 'stellalab.dev' : `${pageTitle} | stellalab.dev`;
}

/**
 * History-API SPA router supporting exact and parameterized routes (e.g. `/cgi/:slug`).
 * Route modules export:
 *   { id, title, mount(ctx) → Promise<void> | void, unmount() }
 * ctx = { root: HTMLElement, sm: SceneManager, navigate, params: Object }
 */
export class Router {
  constructor({ routes, root, sm, notFound, loader, loadingManager }) {
    this.routes = routes; // { '/path': () => import('...'), '/cgi/:slug': () => import('...') }
    this.root = root;
    this.sm = sm;
    this.notFound = notFound;
    this.loader = loader ?? null;
    this.loadingManager = loadingManager ?? loader?.loadingManager ?? null;
    this.current = null;
    this.currentParams = {};
    this.visitedPaths = new Set();
    this.busy = Promise.resolve();

    if (typeof document !== 'undefined') {
      document.addEventListener('click', (e) => {
        const a = e.target.closest('a[data-link]');
        if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
        const url = new URL(a.href);
        if (url.origin !== location.origin) return;
        e.preventDefault();
        this.navigate(url.pathname);
      });
    }

    if (typeof window !== 'undefined') {
      let wasCompact = isCompactOrPortrait();
      window.addEventListener('popstate', () => {
        const p = Router.normalize(location.pathname);
        this._syncTitleForPath(p);
        this._render(p);
      });
      window.addEventListener('resize', () => {
        const nextCompact = isCompactOrPortrait();
        if (nextCompact && !wasCompact && HUD_ROUTE_IDS.has(this.current?.id)) {
          setHudCollapsed(this.root?.querySelector('.hud-shell'), true);
        }
        wasCompact = nextCompact;
      });
    }
  }

  static normalize(path) {
    const p = path.replace(/\/+$/, '');
    if (p === '' || p.toLowerCase() === '/home') return '/';
    return p;
  }

  start() {
    const raw = location.pathname.replace(/\/+$/, '') || '/';
    const path = Router.normalize(raw);
    if (raw !== path && typeof history !== 'undefined') {
      history.replaceState({}, '', path);
    }
    this._syncTitleForPath(path);
    return this._render(path);
  }

  navigate(path) {
    const p = Router.normalize(path);
    if (p === Router.normalize(location.pathname)) return this.busy;
    this._syncTitleForPath(p);
    history.pushState({}, '', p);
    return this._render(p);
  }

  _syncTitleForPath(path) {
    if (typeof document === 'undefined') return;
    if (!this.isKnownRoute(path)) {
      document.title = formatDocumentTitle('404');
      return;
    }
    const immediate = ROUTE_TITLES[path];
    if (immediate) {
      document.title = formatDocumentTitle(immediate);
    }
  }

  _render(path) {
    this.busy = this.busy.then(() => this._swap(Router.normalize(path))).catch((err) => console.error(err));
    return this.busy;
  }

  _matchRoute(path) {
    // 1. Direct exact match
    if (this.routes[path]) {
      return { loader: this.routes[path], params: {} };
    }

    // 2. Pattern match (e.g. '/cgi/:slug')
    const pathSegments = path.split('/').filter(Boolean);

    for (const [pattern, loader] of Object.entries(this.routes)) {
      if (!pattern.includes(':')) continue;
      const patternSegments = pattern.split('/').filter(Boolean);
      if (patternSegments.length !== pathSegments.length) continue;

      const params = {};
      let matches = true;

      for (let i = 0; i < patternSegments.length; i++) {
        if (patternSegments[i].startsWith(':')) {
          const paramName = patternSegments[i].slice(1);
          try {
            params[paramName] = decodeURIComponent(pathSegments[i]);
          } catch {
            matches = false; // malformed percent-encoding is a 404
            break;
          }
        } else if (patternSegments[i] !== pathSegments[i]) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return { loader, params };
      }
    }

    // Fallback to notFound
    return { loader: this.notFound, params: {} };
  }

  isKnownRoute(path) {
    const { loader, params } = this._matchRoute(Router.normalize(path));
    if (loader === this.notFound) return false;
    if (params?.slug && !getCgiProjectBySlug(params.slug)) return false;
    return true;
  }

  async _swap(path) {
    const getRevealTargets = () => {
      if (!this.root) return [];
      const hudShell = typeof this.root.querySelector === 'function' ? this.root.querySelector('.hud-shell') : null;
      if (hudShell?.children?.length) {
        const extras = typeof this.root.querySelectorAll === 'function' ? [...this.root.querySelectorAll('.si-depth-pip')] : [];
        return [...hudShell.children, ...extras];
      }
      if (!this.root.children?.length) return [this.root];
      return [...this.root.children].filter((el) => !el.classList?.contains('back-to-top'));
    };

    const isKnown = this.isKnownRoute(path);
    const isInitialBoot404 = !this.current && !isKnown;
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (typeof document !== 'undefined') {
      const isNotFound = !isKnown;
      document.querySelectorAll('a[data-link]').forEach((a) => {
        const linkPath = Router.normalize(new URL(a.href).pathname);
        const isActive =
          !isNotFound &&
          (linkPath === path || (linkPath !== '/' && path.startsWith(`${linkPath}/`)));
        a.classList.toggle('active', isActive);
      });
    }

    if (this.current) {
      if (typeof gsap !== 'undefined' && this.root && typeof document !== 'undefined' && !reducedMotion) {
        const glCanvas = document.getElementById('gl');
        const exitTargets = getRevealTargets();
        await gsap.to(glCanvas ? [...exitTargets, glCanvas] : exitTargets, {
          autoAlpha: 0,
          duration: 0.2,
          ease: 'power2.in',
        });
      }
      this.current.unmount?.();
      this.sm?.clearView?.();
    }

    const swapExecution = async () => {
      const { loader, params } = this._matchRoute(path);
      const mod = (await loader()).default;

      if (this.root) {
        this.root.innerHTML = '';
      }
      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0);
      }
      if (typeof document !== 'undefined' && document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      const pageTitle = typeof mod.title === 'function' ? mod.title(params) : mod.title;
      if (typeof document !== 'undefined') {
        document.title = formatDocumentTitle(pageTitle);

        if (document.body) {
          document.body.dataset.route = mod.id;
        }
      }

      setCurrentRoute(mod.id);
      this.current = mod;
      this.currentParams = params;

      if (typeof gsap !== 'undefined' && this.root && !isInitialBoot404) {
        gsap.set(this.root, { autoAlpha: 0 });
      }

      if (mod.requiresWebGL && this.sm && !this.sm.renderer) {
        this.root.innerHTML = renderRouteErrorMarkup({
          title: '3D view needs WebGL',
          description: 'This browser could not create a WebGL context. Enable hardware acceleration or try another browser. The CGI and About pages work without it.',
          path,
        });
        return;
      }

      await mod.mount({
        root: this.root,
        sm: this.sm,
        navigate: (p) => this.navigate(p),
        params,
        loader: this.loader,
        loadingManager: this.loadingManager,
      });

      const isHudRoute = HUD_ROUTE_IDS.has(mod.id);
      if (isHudRoute && typeof window !== 'undefined' && isCompactOrPortrait()) {
        setHudCollapsed(this.root?.querySelector('.hud-shell'), true);
      }

      if (typeof gsap !== 'undefined' && this.root && !isInitialBoot404) {
        const enterTargets = getRevealTargets();
        if (enterTargets.length) {
          gsap.set(enterTargets, {
            opacity: 0,
            ...(isHudRoute ? { y: -10 } : {}),
          });
        }
      }
    };

    // A failed chunk load or mount must never leave the page blank.
    const swapOrShowError = async () => {
      try {
        await swapExecution();
      } catch (err) {
        console.error(err);
        try {
          this.current?.unmount?.();
        } catch (unmountError) {
          console.error(unmountError);
        }
        this.current = null;
        this.sm?.clearView?.();
        this.visitedPaths.delete(path);
        if (this.root) {
          this.root.innerHTML = renderRouteErrorMarkup({
            title: 'This page failed to load',
            description: 'The connection may have dropped, or the site was updated while this tab was open.',
            path,
          });
        }
        if (typeof document !== 'undefined' && document.body) document.body.dataset.route = 'error';
      }
    };

    const isFirstNavigationVisit = Boolean(this.current) && isKnown && !this.visitedPaths.has(path);
    if (isKnown) this.visitedPaths.add(path);

    const shouldTrackLoader = this.loader && typeof this.loader.trackTask === 'function' && isKnown;
    if (shouldTrackLoader) {
      const navLabel =
        ROUTE_LABELS[path] ??
        (path.startsWith('/cgi/')
          ? getCgiProjectBySlug(path.slice(5))?.title.toUpperCase() ?? ROUTE_LABELS['/cgi']
          : path);
      await this.loader.trackTask(swapOrShowError, `NAVIGATING // ${navLabel}`, isFirstNavigationVisit ? 0 : 150);
    } else {
      await swapOrShowError();
    }

    if (typeof gsap !== 'undefined' && typeof document !== 'undefined') {
      const glCanvas = document.getElementById('gl');
      const isProjectHudRoute = HUD_ROUTE_IDS.has(this.current?.id);

      if (glCanvas) {
        const glTween = gsap.to(glCanvas, {
          autoAlpha: 1,
          duration: reducedMotion ? 0 : 0.28,
          ease: 'power2.out',
          clearProps: 'opacity,visibility',
        });
        if (isProjectHudRoute && !reducedMotion) {
          await glTween;
        }
      }
      if (this.root) {
        const targets = getRevealTargets();
        gsap.set(this.root, { autoAlpha: 1, clearProps: 'opacity,visibility,transform,clipPath' });
        if (!this.loader?.isBooting) {
          this.current?.onReveal?.(reducedMotion);
        }
        if (isInitialBoot404 || reducedMotion) {
          gsap.set(targets, { opacity: 1, clearProps: 'opacity,transform' });
        } else {
          await gsap.fromTo(
            targets,
            { opacity: 0, ...(isProjectHudRoute ? { y: -10 } : {}) },
            {
              opacity: 1,
              ...(isProjectHudRoute ? { y: 0 } : {}),
              duration: 0.26,
              ease: 'power2.out',
              clearProps: 'opacity,transform',
            },
          );
        }
      }
    }
  }
}
