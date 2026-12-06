// A tab that stays open, or that the browser restores from its history cache, keeps running the build it
// first loaded. Each build has its own hashed entry script, so a different one in the deployed index.html
// means this tab is stale. It reloads on load and whenever the tab comes back to the foreground.
const ENTRY = /\/assets\/index-[\w-]+\.js/;
const RELOAD_GAP_MS = 60_000;
const STAMP_KEY = 'stellalab:fresh-reload';

const STAMP = /<meta name="asset-stamp" content="([\w-]+)"/;

export const entryOf = (html) => html.match(ENTRY)?.[0] ?? null;

export const stampOf = (html) => html.match(STAMP)?.[1] ?? null;

/** Reloads at most once a minute, so a deploy that is still rolling out cannot cause a reload loop. */
function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(STAMP_KEY)) || 0;
    if (Date.now() - last < RELOAD_GAP_MS) return;
    sessionStorage.setItem(STAMP_KEY, String(Date.now()));
  } catch {
    // Storage is blocked: reload anyway, the gap check is only a safety net.
  }
  location.reload();
}

export function watchForNewBuild() {
  const running = document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src');
  if (!running) return; // dev server: no hashed entry to compare
  const runningStamp = document.querySelector('meta[name="asset-stamp"]')?.content ?? null;

  const check = async () => {
    try {
      const html = await (await fetch('/', { cache: 'no-store' })).text();
      const latest = entryOf(html);
      const stamp = stampOf(html);
      if ((latest && latest !== running) || (stamp && runningStamp && stamp !== runningStamp)) reloadOnce();
    } catch {
      // Offline or the request failed: keep the running build.
    }
  };

  check();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  addEventListener('pageshow', (e) => e.persisted && check());
  // A route chunk of the old build no longer exists on the server after a deploy.
  addEventListener('vite:preloadError', (e) => {
    e.preventDefault();
    reloadOnce();
  });
}
