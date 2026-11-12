import { gsap } from 'gsap';
import { setCurrentRoute } from './telemetry.js';

/**
 * History-API SPA router for the 5 fixed routes. Each route module exports
 *   { id, title, mount(ctx) → Promise<void> | void, unmount() }
 * ctx = { root: HTMLElement, sm: SceneManager, navigate }
 * Deep links / reloads work in dev (Vite appType 'spa') and on Vercel (vercel.json rewrite).
 */
export class Router {
  constructor({ routes, root, sm, notFound }) {
    this.routes = routes; // { '/path': () => import('...') }
    this.root = root;
    this.sm = sm;
    this.notFound = notFound;
    this.current = null;
    this.busy = Promise.resolve();

    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-link]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return;
      e.preventDefault();
      this.navigate(url.pathname);
    });
    window.addEventListener('popstate', () => this._render(location.pathname));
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

  async _swap(path) {
    const loader = this.routes[path] ?? this.notFound;
    const mod = (await loader()).default;

    if (this.current) {
      await gsap.to(this.root, { autoAlpha: 0, y: 12, duration: 0.3, ease: 'power2.in' });
      this.current.unmount?.();
      this.sm.clearView();
    }
    this.root.innerHTML = '';
    document.title = `${mod.title} · STELLALAB.DEV`;
    document.querySelectorAll('a[data-link]').forEach((a) => {
      a.classList.toggle('active', Router.normalize(new URL(a.href).pathname) === path);
    });
    document.body.dataset.route = mod.id;
    setCurrentRoute(mod.id);
    this.current = mod;
    await mod.mount({ root: this.root, sm: this.sm, navigate: (p) => this.navigate(p) });
    window.scrollTo(0, 0);
    await gsap.fromTo(this.root, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out' });
  }
}
