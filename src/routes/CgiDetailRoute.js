import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { renderBackToTopButton, attachBackToTop } from '../core/backToTop.js';
import { escapeHtml, renderNotFoundMarkup } from '../core/notFoundView.js';
import { getCgiProjectBySlug } from '../data/cgiProjects.js';

let scene, camera, backdropGroup, backToTop;

function renderDetailedViewport(canvas, project) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 1280);
  const h = (canvas.height = 720);

  // Background
  const grad = ctx.createRadialGradient(w / 2, h / 2, 80, w / 2, h / 2, w / 1.4);
  grad.addColorStop(0, '#1E1C28');
  grad.addColorStop(0.6, '#141418');
  grad.addColorStop(1, '#0B0B0E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Grid system
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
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
  const accent = project.accent || '#826DF6';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  // Concentric geometric alignment rings
  ctx.strokeStyle = 'rgba(130, 109, 246, 0.25)';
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
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.strokeRect(cx - bSize / 2, cy - bSize / 2, bSize, bSize);
  });

  // Central glow
  const coreGlow = ctx.createRadialGradient(0, 0, 10, 0, 0, 180);
  coreGlow.addColorStop(0, '#FFFFFF');
  coreGlow.addColorStop(0.2, accent);
  coreGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 180, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Viewport OSD (On-Screen Display) Telemetry
  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.fillStyle = '#A899FA';
  ctx.fillText(`LOOKDEV_VIEWPORT // ${project.title.toUpperCase()}`, 36, 42);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.fillText(`COLOR_SPACE: ${project.specs.colorSpace}`, 36, 62);
  ctx.fillText(`RES: ${project.specs.resolution}`, 36, 82);

  ctx.fillStyle = '#6EE7B7';
  ctx.fillText(`RENDER_SAMPLE: 4096 [CONVERGED]`, w - 240, 42);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillText(`FPS: 60.0 (ACES OCIO)`, w - 240, 62);
}

function renderGalleryThumb(canvas, item, project) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);

  ctx.fillStyle = '#111116';
  ctx.fillRect(0, 0, w, h);

  // Background subtle grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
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
  const accent = project.accent || '#826DF6';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  if (item.tag?.toLowerCase().includes('shading') || item.tag?.toLowerCase().includes('macro')) {
    // Normal map gradient sphere
    const sphereGrad = ctx.createRadialGradient(-30, -30, 10, 0, 0, 90);
    sphereGrad.addColorStop(0, '#A899FA');
    sphereGrad.addColorStop(0.5, '#4F46E5');
    sphereGrad.addColorStop(1, '#1E1B4B');
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 90, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.tag?.toLowerCase().includes('comp') || item.tag?.toLowerCase().includes('breakdown')) {
    // Multi-pass horizontal layer slices
    [-60, -20, 20, 60].forEach((y, i) => {
      ctx.fillStyle = i % 2 === 0 ? accent : 'rgba(110, 231, 183, 0.4)';
      ctx.fillRect(-180, y, 360, 24);
    });
  } else {
    // Beauty pass perspective geometry
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    for (let s = 40; s <= 120; s += 30) {
      ctx.strokeRect(-s, -s * 0.6, s * 2, s * 1.2);
    }
  }

  ctx.restore();

  ctx.font = '11px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillText(`${item.tag.toUpperCase()} // ${item.id}`, 20, h - 16);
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
      scene.background = new THREE.Color(0x141416);

      camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
      camera.position.set(0, 0, 8);

      sm.setView({ scene, camera });
      return;
    }

    root.innerHTML = `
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
          <canvas id="cgi-main-canvas" class="cgi-viewport-canvas"></canvas>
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

        <!-- Gallery / Render Breakdown -->
        <section class="cgi-gallery">
          <h2>Lighting &amp; LookDev Breakdowns</h2>
          <div class="cgi-gallery-grid">
            ${project.gallery
              .map(
                (g) => `
              <div class="cgi-gallery-item">
                <div class="cgi-gallery-media">
                  <canvas class="cgi-gallery-canvas" data-id="${g.id}"></canvas>
                  <span class="cgi-gallery-badge">${g.tag}</span>
                </div>
                <div class="cgi-gallery-info">
                  <h4>${g.title}</h4>
                  <p>${g.caption}</p>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </section>
      </div>
      ${renderBackToTopButton('cgi-detail-top-btn')}
    `;

    // Render primary viewport canvas
    const mainCanvas = root.querySelector('#cgi-main-canvas');
    if (mainCanvas) renderDetailedViewport(mainCanvas, project);

    // Render gallery canvases
    root.querySelectorAll('.cgi-gallery-canvas').forEach((cv) => {
      const gId = cv.dataset.id;
      const gItem = project.gallery.find((item) => item.id === gId);
      if (gItem) renderGalleryThumb(cv, gItem, project);
    });

    // 3D Background: Clean atmospheric ambient
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);
    scene.fog = new THREE.FogExp2(0x141416, 0.02);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 15);

    backdropGroup = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(8, 0.04, 16, 80);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x826df6,
      transparent: true,
      opacity: 0.14,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 3;
    backdropGroup.add(ring);
    scene.add(backdropGroup);

    sm.setView({
      scene,
      camera,
      update(dt) {
        ring.rotation.z += dt * 0.05;
      },
    });

    backToTop = attachBackToTop(
      root,
      '#cgi-detail-top-btn',
      () => root.querySelector('.cgi-gallery-item:last-child') || root.querySelector('.cgi-detail'),
    );

    gsap.from('.cgi-detail-header, .cgi-viewport, .cgi-content-grid, .cgi-gallery', {
      y: 20,
      autoAlpha: 0,
      stagger: 0.07,
      duration: 0.45,
      ease: 'power2.out',
    });
  },
  unmount() {
    backToTop?.destroy();
    backToTop = null;
    if (scene) {
      disposeObject(scene);
      scene = camera = backdropGroup = null;
    }
  },
};
