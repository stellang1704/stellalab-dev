import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { renderBackToTopButton, attachBackToTop } from '../core/backToTop.js';
import { escapeHtml, renderNotFoundMarkup } from '../core/notFoundView.js';
import { getBackdropHex, getTheme, onThemeChange } from '../core/theme.js';
import { getAdjacentCgiProjects, getCgiProjectBySlug } from '../data/cgiProjects.js';

let scene, camera, backToTop, offTheme, cleanupGallery, cleanupPager;

/** Image source for a theme; entries without a dark version use the same file in both. */
function themedImage(entry, theme) {
  return theme === 'dark' && entry.darkImageUrl ? entry.darkImageUrl : entry.imageUrl;
}

/** `src` for the active theme, plus both sources when a theme change has to swap them. */
function themedSrcAttributes(entry) {
  const themes = entry.darkImageUrl ? ` data-light="${entry.imageUrl}" data-dark="${entry.darkImageUrl}"` : '';
  return `src="${themedImage(entry, getTheme())}"${themes}`;
}

function renderGalleryImage(entry, alt) {
  const full = themedImage(entry, getTheme());
  const thumb = toWebflowThumbUrl(full);
  // Only resized CDN copies need a fallback to the original file.
  const source = thumb === full
    ? themedSrcAttributes(entry)
    : `src="${thumb}" data-fb="${full}" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb}"`;
  return `<img class="cgi-gallery-img" ${source} alt="${alt}" loading="lazy" decoding="async" draggable="false" />`;
}

function renderAssetBudget(assets) {
  const format = (n) => n.toLocaleString('en-US');
  const total = (key) => format(assets.reduce((sum, a) => sum + a[key], 0));
  return `
    <section class="cgi-section">
      <h2>Asset Budget</h2>
      <div class="cgi-budget-wrap">
        <table class="cgi-budget">
          <thead>
            <tr><th scope="col">Asset</th><th scope="col">Triangles</th><th scope="col">Target</th><th scope="col">Draw Calls</th><th scope="col">Size</th></tr>
          </thead>
          <tbody>
            ${assets.map((a) => `<tr><th scope="row">${a.name}</th><td>${format(a.triangles)}</td><td>${a.budget ? format(a.budget) : a.target}</td><td>${a.drawCalls}</td><td>${a.sizeKB} KB</td></tr>`).join('')}
          </tbody>
          <tfoot>
            <tr><th scope="row">Total</th><td>${total('triangles')}</td><td>&mdash;</td><td>${total('drawCalls')}</td><td>${total('sizeKB')} KB</td></tr>
          </tfoot>
        </table>
      </div>
    </section>`;
}

function toYouTubeEmbedUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match =
    trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/) ||
    trimmed.match(/^([a-zA-Z0-9_-]{11})$/);
  return match ? `https://www.youtube.com/embed/${match[1]}?rel=0` : null;
}

function toWebflowThumbUrl(url) {
  if (!url || !url.includes('website-files.com') || !url.endsWith('.webp') || /-p-\d+\.webp$/.test(url)) {
    return url;
  }
  return url.replace(/\.webp$/, '-p-800.webp');
}

/** One side of the project pager; without a project it renders as an inactive placeholder. */
function renderPagerLink(project, rel) {
  const label = rel === 'next' ? 'Next Collection →' : '← Previous Collection';
  if (!project) return `<span class="cgi-pager-off" aria-disabled="true">${label}</span>`;
  const direction = rel === 'next' ? 'Next' : 'Previous';
  return `<a class="cgi-pager-link" href="/cgi/${project.slug}" data-link rel="${rel}" data-title="${project.title}" aria-label="${direction} collection: ${project.title}">${label}</a>`;
}

/**
 * Project-title tooltip for the pager. It follows the cursor, below it and towards the side the
 * link leads to; keyboard focus shows it under the link.
 */
function setupPagerTooltip(root) {
  const links = [...root.querySelectorAll('.cgi-pager-link')];
  const tip = document.createElement('div');
  tip.className = 'hud-tooltip cgi-pager-tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tip);

  const hide = () => tip.classList.remove('is-visible');
  const show = (link, x, y) => {
    tip.textContent = link.dataset.title;
    tip.classList.add('is-visible');
    const left = link.rel === 'prev' ? x - tip.offsetWidth - 8 : x + 14;
    const below = y + 20;
    const top = below + tip.offsetHeight + 8 > window.innerHeight ? y - tip.offsetHeight - 12 : below;
    tip.style.left = `${Math.round(Math.max(8, Math.min(left, window.innerWidth - tip.offsetWidth - 8)))}px`;
    tip.style.top = `${Math.round(top)}px`;
  };
  const showUnder = (link) => {
    const r = link.getBoundingClientRect();
    show(link, link.rel === 'prev' ? r.right + 8 : r.left - 14, r.bottom - 12);
  };

  for (const link of links) {
    link.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') show(link, e.clientX, e.clientY);
    });
    link.addEventListener('pointerleave', hide);
    link.addEventListener('click', hide);
    link.addEventListener('focus', () => {
      if (link.matches(':focus-visible')) showUnder(link);
    });
    link.addEventListener('blur', hide);
  }
  // Tabbing to the pager scrolls it into view, so a focused link keeps its tooltip.
  const onScroll = () => {
    const focused = links.find((link) => link.matches(':focus-visible'));
    if (focused) showUnder(focused);
    else hide();
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    window.removeEventListener('scroll', onScroll);
    tip.remove();
  };
}

function setupGalleryInteractions(root, project) {
  const track = root.querySelector('.cgi-gallery-track');
  const prevBtn = root.querySelector('.cgi-gallery-arrow[data-dir="-1"]');
  const nextBtn = root.querySelector('.cgi-gallery-arrow[data-dir="1"]');
  if (!track) return () => {};

  const syncArrows = () => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    if (prevBtn) prevBtn.disabled = track.scrollLeft <= 2;
    if (nextBtn) nextBtn.disabled = track.scrollLeft >= maxScroll - 2;
  };
  syncArrows();
  track.addEventListener('scroll', syncArrows, { passive: true });
  window.addEventListener('resize', syncArrows);

  const onArrowClick = (e) => {
    const btn = e.currentTarget;
    const dir = Number(btn.dataset.dir) || 1;
    const step = Math.max(300, track.clientWidth * 0.72);
    track.scrollBy({ left: dir * step, behavior: 'smooth' });
  };
  prevBtn?.addEventListener('click', onArrowClick);
  nextBtn?.addEventListener('click', onArrowClick);

  let isDown = false;
  let startX = 0;
  let startScroll = 0;
  let dragged = false;

  const onPointerDown = (e) => {
    // Touch uses native momentum scrolling; only desktop mouse drags scrollLeft manually.
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    isDown = true;
    dragged = false;
    startX = e.clientX;
    startScroll = track.scrollLeft;
    track.classList.add('is-dragging');
  };
  const onPointerMove = (e) => {
    if (!isDown) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) dragged = true;
    if (dragged) track.scrollLeft = startScroll - dx;
  };
  const endDrag = () => {
    if (!isDown) return;
    isDown = false;
    track.classList.remove('is-dragging');
  };

  track.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  let activeLightbox = null;
  let activeLightboxIndex = -1;
  let stepLightbox = null;

  const closeLightbox = () => {
    if (!activeLightbox) return;
    activeLightbox.remove();
    activeLightbox = null;
    activeLightboxIndex = -1;
    stepLightbox = null;
  };
  const onKeyDown = (e) => {
    if (!activeLightbox) return;
    if (e.key === 'Escape') {
      closeLightbox();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepLightbox?.(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepLightbox?.(1);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const openLightbox = (itemEl) => {
    const startIdx = Number(itemEl.dataset.index);
    const total = project.gallery.length;
    if (!Number.isInteger(startIdx) || !project.gallery[startIdx]) return;

    closeLightbox();
    const hasNav = total > 1;
    const box = document.createElement('div');
    box.className = 'cgi-lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = `
      <button type="button" class="cgi-lightbox-close" aria-label="Close preview">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
      <div class="cgi-lightbox-stage">
        <div class="cgi-lightbox-media">
          <img class="cgi-lightbox-img" src="" alt="" draggable="false" />
        </div>
        ${hasNav ? `
          <div class="cgi-lightbox-bar">
            <button type="button" class="cgi-lightbox-nav cgi-lightbox-prev" data-dir="-1" aria-label="Previous image">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4" /></svg>
            </button>
            <div class="cgi-lightbox-counter" aria-live="polite"></div>
            <button type="button" class="cgi-lightbox-nav cgi-lightbox-next" data-dir="1" aria-label="Next image">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
            </button>
          </div>
        ` : ''}
      </div>
    `;

    const mediaEl = box.querySelector('.cgi-lightbox-media');
    let currentImg = box.querySelector('.cgi-lightbox-img');
    const prevNav = box.querySelector('.cgi-lightbox-prev');
    const nextNav = box.querySelector('.cgi-lightbox-next');
    const counterEl = box.querySelector('.cgi-lightbox-counter');

    let renderSeq = 0;

    // Zalo-PC-style zoom & pan state: wheel zoom at cursor, drag pan when > 1x, double-click/tap toggle, pinch on touch.
    const MAX_ZOOM = 4;
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let suppressCloseClick = false;

    const clampPan = () => {
      if (zoom <= 1.001) {
        zoom = 1;
        panX = 0;
        panY = 0;
        return;
      }
      const maxX = Math.max(0, (currentImg.offsetWidth * zoom - mediaEl.clientWidth) * 0.5);
      const maxY = Math.max(0, (currentImg.offsetHeight * zoom - mediaEl.clientHeight) * 0.5);
      panX = Math.max(-maxX, Math.min(maxX, panX));
      panY = Math.max(-maxY, Math.min(maxY, panY));
    };

    const applyZoom = (smooth = false) => {
      clampPan();
      box.classList.toggle('is-zoomed', zoom > 1);
      mediaEl.classList.toggle('is-zoomed', zoom > 1);
      currentImg.classList.toggle('is-zoom-anim', smooth);
      currentImg.style.transform = zoom === 1 ? '' : `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
    };

    const resetZoom = (smooth = false) => {
      zoom = 1;
      panX = 0;
      panY = 0;
      applyZoom(smooth);
    };

    const zoomAt = (nextScale, clientX, clientY, smooth = false) => {
      const clampedScale = Math.max(1, Math.min(MAX_ZOOM, nextScale));
      if (clampedScale <= 1.01) {
        resetZoom(smooth);
        return;
      }
      const rect = mediaEl.getBoundingClientRect();
      const px = clientX - (rect.left + rect.width * 0.5);
      const py = clientY - (rect.top + rect.height * 0.5);
      const ratio = clampedScale / zoom;
      panX = px - (px - panX) * ratio;
      panY = py - (py - panY) * ratio;
      zoom = clampedScale;
      applyZoom(smooth);
    };

    const preloadAdjacent = (idx) => {
      const theme = getTheme();
      for (const neighbor of [idx - 1, idx + 1]) {
        const entry = project.gallery[neighbor];
        if (!entry) continue;
        const pre = new Image();
        pre.src = themedImage(entry, theme);
      }
    };

    const renderIndex = (nextIdx, animate = false) => {
      const clamped = Math.max(0, Math.min(total - 1, nextIdx));
      if (clamped === activeLightboxIndex) return;
      activeLightboxIndex = clamped;
      const seq = ++renderSeq;
      const entry = project.gallery[clamped];
      const src = themedImage(entry, getTheme());
      const alt = `${project.title}, image ${clamped + 1}`;

      box.setAttribute('aria-label', alt);
      if (prevNav) prevNav.disabled = clamped === 0;
      if (nextNav) nextNav.disabled = clamped === total - 1;
      if (counterEl) counterEl.textContent = `${clamped + 1} / ${total}`;
      preloadAdjacent(clamped);

      if (!animate) {
        resetZoom(false);
        currentImg.src = src;
        currentImg.alt = alt;
        return;
      }

      // True 2-layer crossfade: decode incoming image first, then dissolve directly over previous frame.
      const nextImg = document.createElement('img');
      nextImg.className = 'cgi-lightbox-img is-entering';
      nextImg.alt = alt;
      nextImg.draggable = false;
      nextImg.src = src;

      const decoded = nextImg.decode ? nextImg.decode().catch(() => {}) : Promise.resolve();
      decoded.then(() => {
        if (seq !== renderSeq || !activeLightbox) return;
        const prevImg = currentImg;
        currentImg = nextImg;
        resetZoom(false);
        mediaEl.appendChild(nextImg);
        // Commit initial opacity: 0 before crossfading both layers simultaneously.
        nextImg.getBoundingClientRect();
        nextImg.classList.remove('is-entering');
        prevImg.classList.add('is-leaving');
        setTimeout(() => {
          prevImg.remove();
        }, 230);
      });
    };

    stepLightbox = (dir) => {
      const target = activeLightboxIndex + dir;
      if (target < 0 || target >= total) return;
      renderIndex(target, true);
    };

    prevNav?.addEventListener('click', () => stepLightbox(-1));
    nextNav?.addEventListener('click', () => stepLightbox(1));

    // Wheel zoom (desktop mouse & trackpad) — locks background page scroll while lightbox is open.
    box.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (!ev.deltaY) return;
      const factor = Math.max(0.75, Math.min(1.35, Math.exp(-ev.deltaY * 0.0018)));
      zoomAt(zoom * factor, ev.clientX, ev.clientY, false);
    }, { passive: false });

    // Double-click (desktop mouse) toggles 1x <-> 2.2x at cursor; touch uses double-tap below.
    let lastTouchTime = 0;
    mediaEl.addEventListener('dblclick', (ev) => {
      if (performance.now() - lastTouchTime < 450) return;
      if (ev.target !== currentImg) return;
      zoomAt(zoom > 1 ? 1 : 2.2, ev.clientX, ev.clientY, true);
    });

    // Pan when zoomed > 1x (mouse & single-finger touch) + 2-finger pinch zoom + mobile double-tap.
    const touchPts = new Map();
    let panPointerId = null;
    let panStartX = 0;
    let panStartY = 0;
    let panOriginX = 0;
    let panOriginY = 0;
    let didPan = false;
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    mediaEl.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (ev.pointerType !== 'mouse') {
        touchPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (touchPts.size === 2) {
          panPointerId = null;
          mediaEl.classList.remove('is-panning');
          const [a, b] = [...touchPts.values()];
          pinchStartDist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
          pinchStartZoom = zoom;
          return;
        }
      }
      if (zoom <= 1) return;
      panPointerId = ev.pointerId;
      panStartX = ev.clientX;
      panStartY = ev.clientY;
      panOriginX = panX;
      panOriginY = panY;
      didPan = false;
    });

    mediaEl.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse' && touchPts.has(ev.pointerId)) {
        touchPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (touchPts.size === 2) {
          const [a, b] = [...touchPts.values()];
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          zoomAt(pinchStartZoom * (dist / pinchStartDist), (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, false);
          return;
        }
      }
      if (ev.pointerId !== panPointerId) return;
      const dx = ev.clientX - panStartX;
      const dy = ev.clientY - panStartY;
      if (!didPan) {
        if (Math.hypot(dx, dy) <= 4) return;
        didPan = true;
        // Defer capture until an actual drag starts so clicks/dblclicks keep currentImg as target.
        mediaEl.setPointerCapture?.(ev.pointerId);
        mediaEl.classList.add('is-panning');
      }
      panX = panOriginX + dx;
      panY = panOriginY + dy;
      applyZoom(false);
    });

    const endPointer = (ev) => {
      const wasTouch = ev.pointerType !== 'mouse';
      if (wasTouch) {
        lastTouchTime = performance.now();
        touchPts.delete(ev.pointerId);
      }
      if (ev.pointerId === panPointerId) {
        panPointerId = null;
        mediaEl.classList.remove('is-panning');
        if (mediaEl.hasPointerCapture?.(ev.pointerId)) mediaEl.releasePointerCapture(ev.pointerId);
        if (didPan) {
          suppressCloseClick = true;
          setTimeout(() => { suppressCloseClick = false; }, 0);
        }
      }
      // Mobile double-tap on image toggles 1x <-> 2.2x.
      if (wasTouch && ev.type === 'pointerup' && touchPts.size === 0 && !didPan && ev.target === currentImg) {
        const now = performance.now();
        if (now - lastTapTime < 300 && Math.hypot(ev.clientX - lastTapX, ev.clientY - lastTapY) < 32) {
          lastTapTime = 0;
          zoomAt(zoom > 1 ? 1 : 2.2, ev.clientX, ev.clientY, true);
        } else {
          lastTapTime = now;
          lastTapX = ev.clientX;
          lastTapY = ev.clientY;
        }
      }
    };

    mediaEl.addEventListener('pointerup', endPointer);
    mediaEl.addEventListener('pointercancel', endPointer);

    box.addEventListener('click', (ev) => {
      if (suppressCloseClick) return;
      if (
        ev.target === box ||
        ev.target.closest('.cgi-lightbox-close') ||
        ev.target.classList.contains('cgi-lightbox-stage') ||
        ev.target.classList.contains('cgi-lightbox-media')
      ) {
        closeLightbox();
      }
    });

    document.body.appendChild(box);
    activeLightbox = box;
    renderIndex(startIdx, false);
  };

  const onTrackClick = (e) => {
    if (dragged) {
      dragged = false;
      return;
    }
    const itemEl = e.target.closest('.cgi-gallery-item');
    if (itemEl) openLightbox(itemEl);
  };
  const onTrackKeyDown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const itemEl = e.target.closest('.cgi-gallery-item');
    if (itemEl) {
      e.preventDefault();
      openLightbox(itemEl);
    }
  };
  track.addEventListener('click', onTrackClick);
  track.addEventListener('keydown', onTrackKeyDown);

  return () => {
    closeLightbox();
    track.removeEventListener('scroll', syncArrows);
    window.removeEventListener('resize', syncArrows);
    prevBtn?.removeEventListener('click', onArrowClick);
    nextBtn?.removeEventListener('click', onArrowClick);
    track.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('keydown', onKeyDown);
    track.removeEventListener('click', onTrackClick);
    track.removeEventListener('keydown', onTrackKeyDown);
  };
}

export default {
  id: 'cgi-detail',
  title(params) {
    const proj = getCgiProjectBySlug(params?.slug);
    return proj ? proj.title : '404';
  },
  mount({ root, sm, navigate, params }) {
    const project = getCgiProjectBySlug(params?.slug);

    if (!project) {
      const safePath = escapeHtml(typeof location !== 'undefined' ? location.pathname : '/cgi/unknown');
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.route = 'not-found';
      }
      root.innerHTML = renderNotFoundMarkup({
        kicker: 'ERR // 404 &middot; Case Study Not Found',
        title: 'Collection Not Located',
        description: `The requested CGI case study <code class="not-found-path">${safePath}</code> does not exist in this catalog. Return to the CGI gallery or jump directly to an active module below.`,
        actionsHtml: `
          <a class="btn on" href="/cgi" data-link>&larr; All CGI Collections</a>
          <a class="btn" href="/" data-link>Back to Home</a>
        `,
      });

      scene = new THREE.Scene();
      scene.background = new THREE.Color(getBackdropHex());
      offTheme = onThemeChange((t) => scene?.background.setHex(getBackdropHex(t)));

      camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
      camera.position.set(0, 0, 8);

      sm.setView({ scene, camera });
      return;
    }

    const embedUrl = toYouTubeEmbedUrl(project.videoUrl);
    const { prev, next } = getAdjacentCgiProjects(project.slug);
    const specRows = project.specRows ?? [
      ['Render Engine', project.specs.renderer],
      ['Color Management', project.specs.colorSpace],
      ['Native Resolution', project.specs.resolution],
      ['Multi-Pass AOVs', project.specs.passes],
    ];

    root.innerHTML = `
      <div class="cgi-dot-bg" aria-hidden="true"></div>
      <div class="cgi-detail">
        <nav class="cgi-detail-nav">
          <a class="cgi-back-btn" href="/cgi" data-link>← All CGI Collections</a>
        </nav>

        <header class="cgi-detail-header">
          <p class="kicker">Collection ${project.id} // ${project.category}</p>
          <h1>${project.title}</h1>
          <p class="lead">${project.subtitle}</p>

          <div class="cgi-meta-grid">
            <div class="cgi-meta-item">
              <p class="label">Client / Context</p>
              <p class="val">${project.client}</p>
            </div>
            <div class="cgi-meta-item">
              <p class="label">Category</p>
              <p class="val">${project.category}</p>
            </div>
            <div class="cgi-meta-item">
              <p class="label">Production Year</p>
              <p class="val">${project.year}</p>
            </div>
            <div class="cgi-meta-item">
              <p class="label">Deliverables</p>
              <p class="val">${project.deliverables[0]}</p>
            </div>
          </div>
        </header>

        <!-- Main Media Viewport -->
        <div class="cgi-viewport">
          ${
            embedUrl
              ? `<iframe class="cgi-viewport-video" src="${embedUrl}" title="${project.title} — YouTube Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>`
              : `<img class="cgi-viewport-image" ${themedSrcAttributes(project.hero)} alt="${project.title}, overview" decoding="async" />`
          }
        </div>

        <!-- Technical Deep-Dive Grid -->
        <div class="cgi-content-grid">
          <div class="cgi-main-content">
            <section class="cgi-section">
              <h2>Collection Overview</h2>
              <p>${project.overview}</p>
            </section>

            <section class="cgi-section">
              <h2>${project.headings?.challenge ?? 'LookDev &amp; Lighting Challenge'}</h2>
              <p>${project.challenge}</p>
            </section>

            <section class="cgi-section">
              <h2>${project.headings?.approach ?? 'Technical &amp; Compositing Approach'}</h2>
              <p>${project.technicalApproach}</p>
            </section>
            ${project.assets ? renderAssetBudget(project.assets) : ''}

            <section class="cgi-section">
              <h2>Core Techniques &amp; Skills</h2>
              <div class="cgi-tags" style="margin-top: 10px;">
                ${project.skills.map((s) => `<span class="cgi-tag" style="font-size: 11.5px; padding: 4px 10px;">${s}</span>`).join('')}
              </div>
            </section>
          </div>

          <aside class="cgi-specs-sidebar">
            <div class="cgi-specs-card">
              <h3>Technical Specifications</h3>
              <div class="cgi-specs-list">
                ${specRows.map(([label, value]) => `<div class="cgi-specs-row"><span>${label}</span><span>${value}</span></div>`).join('')}
              </div>
            </div>
          </aside>
        </div>

        <!-- Project Gallery -->
        <section class="cgi-gallery">
          <div class="cgi-gallery-head">
            <h2>Collection Gallery</h2>
            <div class="cgi-gallery-controls">
              <button type="button" class="cgi-gallery-arrow" data-dir="-1" aria-label="Scroll gallery left">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4" /></svg>
              </button>
              <button type="button" class="cgi-gallery-arrow" data-dir="1" aria-label="Scroll gallery right">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
              </button>
            </div>
          </div>
          <div class="cgi-gallery-track-wrap">
            <div class="cgi-gallery-track" tabindex="0" aria-label="Collection gallery">
              ${project.gallery
                .map(
                  (g, idx) => `
                <figure class="cgi-gallery-item" data-index="${idx}" data-alt="${project.title}, image ${idx + 1}" role="button" tabindex="0" aria-label="Zoom image ${idx + 1}">
                  <div class="cgi-gallery-media">
                    ${renderGalleryImage(g, `${project.title}, image ${idx + 1}`)}
                  </div>
                </figure>`
                )
                .join('')}
            </div>
          </div>
        </section>

        <nav class="cgi-pager" aria-label="More CGI collections">
          ${renderPagerLink(prev, 'prev')}
          ${renderPagerLink(next, 'next')}
        </nav>
      </div>
      ${renderBackToTopButton('cgi-detail-top-btn')}
    `;

    // Clean Studio Minimal backdrop (ambient radial glow rendered via .cgi-studio-bg)
    const bgHex = getBackdropHex();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 15);

    offTheme = onThemeChange((t) => {
      scene?.background.setHex(getBackdropHex(t));
      root.querySelectorAll('img[data-dark]').forEach((img) => {
        img.src = t === 'dark' ? img.dataset.dark : img.dataset.light;
      });
    });

    sm.setView({ scene, camera });

    backToTop = attachBackToTop(
      root,
      '#cgi-detail-top-btn',
      () => root.querySelector('.cgi-gallery') || root.querySelector('.cgi-detail'),
    );

    cleanupGallery = setupGalleryInteractions(root, project);
    cleanupPager = setupPagerTooltip(root);

    gsap.set('.cgi-detail-header, .cgi-viewport, .cgi-content-grid, .cgi-gallery', { y: 20, autoAlpha: 0 });
  },
  onReveal(reducedMotion = false) {
    gsap.to('.cgi-detail-header, .cgi-viewport, .cgi-content-grid, .cgi-gallery', {
      y: 0,
      autoAlpha: 1,
      stagger: reducedMotion ? 0 : 0.07,
      duration: reducedMotion ? 0 : 0.45,
      ease: 'power2.out',
      clearProps: 'transform,opacity,visibility',
    });
  },
  unmount() {
    cleanupGallery?.();
    cleanupGallery = null;
    cleanupPager?.();
    cleanupPager = null;
    offTheme?.();
    offTheme = null;
    backToTop?.destroy();
    backToTop = null;
    if (scene) {
      disposeObject(scene);
      scene = camera = null;
    }
  },
};
