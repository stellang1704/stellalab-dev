import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { renderBackToTopButton, attachBackToTop } from '../core/backToTop.js';
import { escapeHtml, renderNotFoundMarkup } from '../core/notFoundView.js';
import { getBackdropHex, getTheme, onThemeChange } from '../core/theme.js';
import { cappedDpr } from '../core/viewport.js';
import { getCgiProjectBySlug } from '../data/cgiProjects.js';

let scene, camera, backdropGroup, backToTop, offTheme, onResize, cleanupGallery;

function renderDetailedViewport(canvas, project, theme = getTheme()) {
  const ctx = canvas.getContext('2d');
  const w = 1280;
  const h = 720;
  const dpr = cappedDpr();
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 0 ? rect.width : w;
  const cssH = rect.height > 0 ? rect.height : h;
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  const dark = theme === 'dark';

  // Background
  const grad = ctx.createRadialGradient(w / 2, h / 2, 80, w / 2, h / 2, w / 1.4);
  if (dark) {
    grad.addColorStop(0, '#1E1C28');
    grad.addColorStop(0.6, '#141418');
    grad.addColorStop(1, '#0B0B0E');
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.6, '#F4F4F6');
    grad.addColorStop(1, '#E8E9EE');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Grid system
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(17, 17, 17, 0.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Draw technical centerpiece
  const accent = dark ? (project.accent || '#826DF6') : '#6346E8';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  // Concentric geometric alignment rings
  ctx.strokeStyle = dark ? 'rgba(130, 109, 246, 0.25)' : 'rgba(17, 17, 17, 0.16)';
  ctx.lineWidth = 1.5;
  [120, 180, 240, 280].forEach((r) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Crosshairs & focal reticle
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  const len = 40;
  ctx.beginPath();
  ctx.moveTo(-len, 0); ctx.lineTo(len, 0);
  ctx.moveTo(0, -len); ctx.lineTo(0, len);
  ctx.stroke();

  // Corner HUD brackets
  const bSize = 35;
  [[-w / 2 + 50, -h / 2 + 50], [w / 2 - 50, -h / 2 + 50], [-w / 2 + 50, h / 2 - 50], [w / 2 - 50, h / 2 - 50]].forEach(([cx, cy]) => {
    ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(17, 17, 17, 0.22)';
    ctx.strokeRect(cx - bSize / 2, cy - bSize / 2, bSize, bSize);
  });

  // Central glow
  const coreGlow = ctx.createRadialGradient(0, 0, 10, 0, 0, 180);
  coreGlow.addColorStop(0, dark ? '#FFFFFF' : 'rgba(99, 70, 232, 0.28)');
  coreGlow.addColorStop(0.25, dark ? accent : 'rgba(99, 70, 232, 0.12)');
  coreGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 180, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Viewport OSD (On-Screen Display) Telemetry
  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.fillStyle = dark ? '#A899FA' : '#6346E8';
  ctx.fillText(`LOOKDEV_VIEWPORT // ${project.title.toUpperCase()}`, 36, 42);
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.5)' : 'rgba(17, 17, 17, 0.58)';
  ctx.fillText(`COLOR_SPACE: ${project.specs.colorSpace}`, 36, 62);
  ctx.fillText(`RES: ${project.specs.resolution}`, 36, 82);

  ctx.fillStyle = dark ? '#6EE7B7' : '#059669';
  ctx.fillText(`RENDER_SAMPLE: 4096 [CONVERGED]`, w - 240, 42);
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.4)' : 'rgba(17, 17, 17, 0.48)';
  ctx.fillText(`FPS: 60.0 (ACES OCIO)`, w - 240, 62);
}

function renderGalleryThumb(canvas, item, project, theme = getTheme()) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);
  const dark = theme === 'dark';

  ctx.fillStyle = dark ? '#111116' : '#F4F4F6';
  ctx.fillRect(0, 0, w, h);

  // Background subtle grid
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(17, 17, 17, 0.06)';
  for (let x = 0; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Visual based on tag
  const accent = dark ? (project.accent || '#826DF6') : '#6346E8';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  if (item.tag?.toLowerCase().includes('shading') || item.tag?.toLowerCase().includes('macro')) {
    // Normal map gradient sphere
    const sphereGrad = ctx.createRadialGradient(-30, -30, 10, 0, 0, 90);
    if (dark) {
      sphereGrad.addColorStop(0, '#A899FA');
      sphereGrad.addColorStop(0.5, '#4F46E5');
      sphereGrad.addColorStop(1, '#1E1B4B');
    } else {
      sphereGrad.addColorStop(0, '#FFFFFF');
      sphereGrad.addColorStop(0.45, '#8B7AE8');
      sphereGrad.addColorStop(1, '#2D2748');
    }
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 90, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.tag?.toLowerCase().includes('comp') || item.tag?.toLowerCase().includes('breakdown')) {
    // Multi-pass horizontal layer slices
    [-60, -20, 20, 60].forEach((y, i) => {
      ctx.fillStyle = i % 2 === 0 ? accent : (dark ? 'rgba(110, 231, 183, 0.4)' : 'rgba(17, 17, 17, 0.16)');
      ctx.fillRect(-180, y, 360, 24);
    });
  } else {
    // Beauty pass perspective geometry
    ctx.strokeStyle = dark ? accent : '#111111';
    ctx.lineWidth = 2;
    for (let s = 40; s <= 120; s += 30) {
      ctx.strokeRect(-s, -s * 0.6, s * 2, s * 1.2);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-40, -24, 80, 48);
  }

  ctx.restore();

  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.4)' : 'rgba(17, 17, 17, 0.5)';
  ctx.fillText(`${item.tag.toUpperCase()} // ${item.id}`, 20, h - 16);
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
    if (e.pointerType === 'mouse' && e.button !== 0) return;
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
  const closeLightbox = () => {
    if (!activeLightbox) return;
    activeLightbox.remove();
    activeLightbox = null;
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeLightbox();
  };
  window.addEventListener('keydown', onKeyDown);

  const openLightbox = (itemEl) => {
    const idx = Number(itemEl.dataset.index);
    const entry = project.gallery[idx];
    if (!entry) return;
    const canvas = itemEl.querySelector('canvas');
    const src = entry.imageUrl || (canvas ? canvas.toDataURL('image/png') : '');
    if (!src) return;

    closeLightbox();
    const box = document.createElement('div');
    box.className = 'cgi-lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', entry.title);
    box.innerHTML = `
      <button type="button" class="cgi-lightbox-close" aria-label="Close preview">&times;</button>
      <div class="cgi-lightbox-stage">
        <img class="cgi-lightbox-img" src="${src}" alt="${escapeHtml(entry.title)}" />
        <p class="cgi-lightbox-caption">${escapeHtml(entry.title)} — ${escapeHtml(entry.caption)}</p>
      </div>
    `;
    box.addEventListener('click', (ev) => {
      if (ev.target === box || ev.target.closest('.cgi-lightbox-close') || ev.target.classList.contains('cgi-lightbox-stage')) {
        closeLightbox();
      }
    });
    document.body.appendChild(box);
    activeLightbox = box;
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
        title: 'Project Not Located',
        description: `The requested CGI case study <code class="not-found-path">${safePath}</code> does not exist in this catalog. Return to the CGI gallery or jump directly to an active module below.`,
        actionsHtml: `
          <a class="btn on" href="/cgi" data-link>&larr; Back to CGI Gallery</a>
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

    root.innerHTML = `
      <div class="cgi-dot-bg" aria-hidden="true"></div>
      <div class="cgi-detail">
        <nav class="cgi-detail-nav">
          <a class="cgi-back-btn" href="/cgi" data-link>← All CGI Projects</a>
        </nav>

        <header class="cgi-detail-header">
          <p class="kicker">Project ${project.id} // ${project.category}</p>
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
              : `<canvas id="cgi-main-canvas" class="cgi-viewport-canvas"></canvas>`
          }
        </div>

        <!-- Technical Deep-Dive Grid -->
        <div class="cgi-content-grid">
          <div class="cgi-main-content">
            <section class="cgi-section">
              <h2>Project Overview</h2>
              <p>${project.overview}</p>
            </section>

            <section class="cgi-section">
              <h2>LookDev &amp; Lighting Challenge</h2>
              <p>${project.challenge}</p>
            </section>

            <section class="cgi-section">
              <h2>Technical &amp; Compositing Approach</h2>
              <p>${project.technicalApproach}</p>
            </section>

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
                <div class="cgi-specs-row">
                  <span>Render Engine</span>
                  <span>${project.specs.renderer}</span>
                </div>
                <div class="cgi-specs-row">
                  <span>Color Management</span>
                  <span>${project.specs.colorSpace}</span>
                </div>
                <div class="cgi-specs-row">
                  <span>Native Resolution</span>
                  <span>${project.specs.resolution}</span>
                </div>
                <div class="cgi-specs-row">
                  <span>Multi-Pass AOVs</span>
                  <span>${project.specs.passes}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <!-- Project Gallery -->
        <section class="cgi-gallery">
          <div class="cgi-gallery-head">
            <h2>Project Gallery</h2>
            <div class="cgi-gallery-controls">
              <button type="button" class="cgi-gallery-arrow" data-dir="-1" aria-label="Scroll gallery left">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4" /></svg>
              </button>
              <button type="button" class="cgi-gallery-arrow" data-dir="1" aria-label="Scroll gallery right">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
              </button>
            </div>
          </div>
          <div class="cgi-gallery-track-wrap">
            <div class="cgi-gallery-track" tabindex="0" aria-label="Project gallery">
              ${project.gallery
                .map(
                  (g, idx) => `
                <figure class="cgi-gallery-item" data-index="${idx}" role="button" tabindex="0" aria-label="Zoom ${g.title}">
                  <div class="cgi-gallery-media">
                    ${
                      g.imageUrl
                        ? `<img class="cgi-gallery-img" src="${toWebflowThumbUrl(g.imageUrl)}" data-fb="${g.imageUrl}" onerror="if(this.dataset.fb&&this.src!==this.dataset.fb){this.src=this.dataset.fb}" alt="${g.title}" loading="lazy" decoding="async" draggable="false" />`
                        : `<canvas class="cgi-gallery-canvas" data-id="${g.id}"></canvas>`
                    }
                  </div>
                  <figcaption class="cgi-gallery-info">
                    <h4><span class="cgi-gallery-num">${String(idx + 1).padStart(2, '0')}</span> ${g.title}</h4>
                    <p>${g.caption}</p>
                  </figcaption>
                </figure>`
                )
                .join('')}
            </div>
          </div>
        </section>
      </div>
      ${renderBackToTopButton('cgi-detail-top-btn')}
    `;

    const renderAllCanvases = (theme) => {
      const mainCanvas = root.querySelector('#cgi-main-canvas');
      if (mainCanvas) renderDetailedViewport(mainCanvas, project, theme);
      root.querySelectorAll('.cgi-gallery-canvas').forEach((cv) => {
        const gId = cv.dataset.id;
        const gItem = project.gallery.find((item) => item.id === gId);
        if (gItem) renderGalleryThumb(cv, gItem, project, theme);
      });
    };
    renderAllCanvases(getTheme());
    let resizeRaf = 0;
    onResize = () => {
      if (resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        renderAllCanvases(getTheme());
      });
    };
    window.addEventListener('resize', onResize);

    // Clean Studio Minimal backdrop (ambient radial glow rendered via .cgi-studio-bg)
    const bgHex = getBackdropHex();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 15);

    offTheme = onThemeChange((t) => {
      scene?.background.setHex(getBackdropHex(t));
      renderAllCanvases(t);
    });

    sm.setView({ scene, camera });

    backToTop = attachBackToTop(
      root,
      '#cgi-detail-top-btn',
      () => root.querySelector('.cgi-gallery') || root.querySelector('.cgi-detail'),
    );

    cleanupGallery = setupGalleryInteractions(root, project);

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
    if (onResize) {
      window.removeEventListener('resize', onResize);
      onResize = null;
    }
    offTheme?.();
    offTheme = null;
    backToTop?.destroy();
    backToTop = null;
    if (scene) {
      disposeObject(scene);
      scene = camera = backdropGroup = null;
    }
  },
};
