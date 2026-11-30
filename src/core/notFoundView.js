/**
 * Shared 404 glass panel template used by NotFoundRoute and invalid /cgi/:slug lookups.
 */

export function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function renderNotFoundMarkup({ kicker, title, description, actionsHtml }) {
  return `
    <div class="about-grid-bg" aria-hidden="true"></div>
    <section class="not-found-wrap">
      <div class="panel not-found-panel">
        <p class="kicker">${kicker}</p>
        <div class="not-found-code" aria-hidden="true">404</div>
        <h1>${title}</h1>
        <p class="subtitle">${description}</p>
        <div class="not-found-actions">${actionsHtml}</div>
        <div class="not-found-links">
          <span class="mono not-found-label">ACTIVE MODULES //</span>
          <a href="/lightspace" data-link><span>01</span> Lightspace</a>
          <a href="/spatial-imaging" data-link><span>02</span> Spatial Imaging</a>
          <a href="/robotic-arm" data-link><span>03</span> Robotic Arm</a>
          <a href="/cgi" data-link><span>04</span> CGI</a>
          <a href="/about" data-link><span>05</span> About</a>
        </div>
      </div>
    </section>
  `;
}

/** Panel shown when a route cannot be displayed; a plain link forces a full reload. */
export function renderRouteErrorMarkup({ title, description, path }) {
  return `
    <div class="about-grid-bg" aria-hidden="true"></div>
    <section class="not-found-wrap">
      <div class="panel not-found-panel" role="alert">
        <p class="kicker">ERR // Module Unavailable</p>
        <h1>${title}</h1>
        <p class="subtitle">${description}</p>
        <div class="not-found-actions">
          <a class="btn on" href="${escapeHtml(path)}">Reload page</a>
          <a class="btn" href="/" data-link>Back to Home</a>
        </div>
      </div>
    </section>
  `;
}
