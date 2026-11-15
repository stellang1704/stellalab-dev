import { gsap } from 'gsap';
import { setCurrentRoute } from './telemetry.js';

const ROUTE_LABELS = {
  '/about': 'ABOUT & BACKGROUND',
};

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
      window.addEventListener('popstate', () => this._render(location.pathname));
    }
  }

  static normalize(path) {
    const p = path.replace(/\/+$/, '');
    return p === '' ? '/' : p;
  }

  start() {
    return this._render(location.pathname);
  }

  navigate(path) {
    const p = Router.normalize(path);
    if (p === Router.normalize(location.pathname)) return this.busy;
    history.pushState({}, '', p);
    return this._render(p);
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
          params[paramName] = decodeURIComponent(pathSegments[i]);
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

  async _swap(path) {
    const swapExecution = async () => {
      const { loader, params } = this._matchRoute(path);
      const mod = (await loader()).default;

      if (this.current) {
        if (typeof gsap !== 'undefined' && this.root && typeof document !== 'undefined') {
          await gsap.to(this.root, { autoAlpha: 0, y: 12, duration: 0.25, ease: 'power2.in' });
        }
        this.current.unmount?.();
        this.sm?.clearView?.();
      }

      if (this.root) {
        this.root.innerHTML = '';
      }
      const pageTitle = typeof mod.title === 'function' ? mod.title(params) : mod.title;
      if (typeof document !== 'undefined') {
        document.title = `${pageTitle} · STELLALAB.DEV`;

        // Active state highlighting for navigation links
        document.querySelectorAll('a[data-link]').forEach((a) => {
          const linkPath = Router.normalize(new URL(a.href).pathname);
          const isActive = linkPath === path || (linkPath !== '/' && path.startsWith(linkPath));
          a.classList.toggle('active', isActive);
        });

        if (document.body) {
          document.body.dataset.route = mod.id;
        }
      }

      setCurrentRoute(mod.id);
      this.current = mod;
      this.currentParams = params;

      await mod.mount({
        root: this.root,
        sm: this.sm,
        navigate: (p) => this.navigate(p),
        params,
        loader: this.loader,
        loadingManager: this.loadingManager,
      });

      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0);
      }
      if (typeof gsap !== 'undefined' && this.root && typeof document !== 'undefined') {
        await gsap.fromTo(this.root, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.38, ease: 'power2.out', clearProps: 'transform' });
      }
    };

    if (this.loader && typeof this.loader.trackTask === 'function') {
      const navLabel = ROUTE_LABELS[path] ?? path;
      await this.loader.trackTask(swapExecution(), `NAVIGATING // ${navLabel}`);
    } else {
      await swapExecution();
    }
  }
}
