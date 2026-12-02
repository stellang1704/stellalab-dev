export const THEME_KEY = 'stellalab-theme';
export const THEME_CHANGE_EVENT = 'stellalab:themechange';

export function resolveInitialTheme(stored) {
  return stored === 'dark' ? 'dark' : 'light';
}

export function getTheme() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function getBackdropHex(theme = getTheme()) {
  return theme === 'dark' ? 0x141416 : 0xf8f8f8;
}

export function syncThemeToggleUI(theme = getTheme()) {
  if (typeof document === 'undefined') return;
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', String(isDark));
  const tip = btn.querySelector('.theme-toggle-tip');
  if (tip) tip.textContent = label;
}

export function applyTheme(nextTheme, { persist = true } = {}) {
  const theme = resolveInitialTheme(nextTheme);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
    const metaColor = document.querySelector('meta[name="theme-color"]');
    if (metaColor) metaColor.setAttribute('content', theme === 'dark' ? '#141416' : '#F8F8F8');
    syncThemeToggleUI(theme);
  }
  if (persist && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore storage quota / privacy mode errors */
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { theme } }));
  }
  return theme;
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    document.visibilityState === 'visible' &&
    !reducedMotion
  ) {
    document.documentElement.classList.add('is-theme-switching');
    const transition = document.startViewTransition(() => {
      applyTheme(next);
    });
    transition.ready?.catch(() => {});
    transition.updateCallbackDone?.catch(() => {});
    transition.finished
      .catch(() => {})
      .finally(() => {
        document.documentElement.classList.remove('is-theme-switching');
      });
    return next;
  }

  return applyTheme(next);
}

export function onThemeChange(handler) {
  if (typeof window === 'undefined') return () => {};
  const listener = (e) => handler(e.detail?.theme ?? getTheme());
  window.addEventListener(THEME_CHANGE_EVENT, listener);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, listener);
}
