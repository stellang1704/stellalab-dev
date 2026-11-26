import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { renderBackToTopButton, attachBackToTop } from '../core/backToTop.js';
import { getBackdropHex, getTheme, onThemeChange } from '../core/theme.js';
import { CGI_PROJECTS, CGI_CATEGORIES } from '../data/cgiProjects.js';

let scene, camera, backToTop, offTheme;

/**
 * Procedural canvas thumbnail generator creating distinctive Tech-Art visuals
 * for each CGI project category (wireframe, PBR reflectance, caustics, normal maps, basalt strata).
 */
function renderProceduralThumb(canvas, project, theme = getTheme()) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);
  const dark = theme === 'dark';

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (dark) {
    bg.addColorStop(0, '#0D0D11');
    bg.addColorStop(1, '#1A1824');
  } else {
    bg.addColorStop(0, '#F5F5F7');
    bg.addColorStop(1, '#E8E9EE');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid lines
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(17, 17, 17, 0.06)';
  ctx.lineWidth = 1;
  const step = 40;
  for (let x = 0; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Project-specific procedural visual
  const accent = dark ? (project.accent || '#826DF6') : '#6346E8';
  const ink = dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(17, 17, 17, 0.24)';
  const inkStrong = dark ? '#6FD3FF' : '#111111';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  if (project.slug === 'core-axis') {
    // Sci-fi hard surface facet wireframe & core
    ctx.strokeStyle = dark ? accent : '#111111';
    ctx.lineWidth = 2;
    for (let r = 30; r <= 110; r += 26) {
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 3) {
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    // Central core
    const glow = ctx.createRadialGradient(0, 0, 5, 0, 0, 60);
    glow.addColorStop(0, dark ? '#FFFFFF' : '#6346E8');
    glow.addColorStop(0.35, dark ? accent : 'rgba(99, 70, 232, 0.35)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
  } else if (project.slug === 'glass-horizon') {
    // Architectural perspective vanishing lines & sunlight ray bands
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = dark ? 'rgba(168, 153, 250, 0.4)' : 'rgba(17, 17, 17, 0.22)';
    for (let i = -140; i <= 140; i += 28) {
      ctx.beginPath();
      ctx.moveTo(-w / 2, i * 1.2);
      ctx.lineTo(w / 2, -i * 0.8);
      ctx.stroke();
    }
    const ray = ctx.createLinearGradient(-100, -100, 150, 150);
    ray.addColorStop(0, dark ? 'rgba(255, 230, 180, 0.35)' : 'rgba(99, 70, 232, 0.14)');
    ray.addColorStop(0.5, dark ? 'rgba(130, 109, 246, 0.2)' : 'rgba(17, 17, 17, 0.06)');
    ray.addColorStop(1, 'transparent');
    ctx.fillStyle = ray;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  } else if (project.slug === 'aura-kinetic') {
    // Chronograph concentric gear circles & balance wheel
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    [40, 75, 105, 125].forEach((rad) => {
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
    });
    // Radial tick spokes
    ctx.strokeStyle = accent;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 95, Math.sin(a) * 95);
      ctx.lineTo(Math.cos(a) * 115, Math.sin(a) * 115);
      ctx.stroke();
    }
  } else if (project.slug === 'neo-metropol-fooh') {
    // Dynamic fluid sphere contour lines
    for (let r = 20; r <= 100; r += 16) {
      ctx.strokeStyle = r % 32 === 0 ? inkStrong : (dark ? 'rgba(130, 109, 246, 0.35)' : 'rgba(99, 70, 232, 0.4)');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.3, r * 0.8, Math.PI / 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (project.slug === 'obsidian-strata') {
    // Procedural basalt cliff strata & stepped hexagonal column silhouettes
    const cols = 9;
    const colW = 34;
    const startX = -((cols - 1) * colW) / 2;
    for (let i = 0; i < cols; i++) {
      const dist = Math.abs(i - (cols - 1) / 2);
      const colH = 128 - dist * 18 + (i % 2 === 0 ? 14 : -8);
      const x = startX + i * colW;
      const topY = 92 - colH;
      ctx.fillStyle = dark
        ? `rgba(130, 109, 246, ${0.08 + (4 - dist) * 0.03})`
        : `rgba(17, 17, 17, ${0.05 + (4 - dist) * 0.025})`;
      ctx.strokeStyle = i === 4 ? accent : (dark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(17, 17, 17, 0.32)');
      ctx.lineWidth = i === 4 ? 2 : 1.25;
      ctx.beginPath();
      ctx.rect(x - 13, topY, 26, colH);
      ctx.fill();
      ctx.stroke();
      // Horizontal geological strata ticks
      for (let sy = topY + 18; sy < 86; sy += 22) {
        ctx.beginPath();
        ctx.moveTo(x - 10, sy);
        ctx.lineTo(x + 10, sy);
        ctx.stroke();
      }
    }
    // Layered volumetric fog horizon ribbons
    for (let f = 0; f < 3; f++) {
      ctx.strokeStyle = f === 1 ? accent : ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const baseY = 48 + f * 22;
      for (let x = -w / 2; x <= w / 2; x += 12) {
        const y = baseY + Math.sin(x * 0.018 + f * 1.4) * 7;
        x === -w / 2 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    // Prism dispersion wave ribbons
    for (let i = -3; i <= 3; i++) {
      ctx.strokeStyle = i % 2 === 0 ? accent : inkStrong;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = -w / 2; x <= w / 2; x += 10) {
        const y = Math.sin((x + i * 40) * 0.02) * 45 + i * 18;
        x === -w / 2 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  // Crosshair coordinate overlay
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(17, 17, 17, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-15, 0); ctx.lineTo(15, 0);
  ctx.moveTo(0, -15); ctx.lineTo(0, 15);
  ctx.stroke();

  ctx.restore();

  // Technical footer tag in canvas
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.4)' : 'rgba(17, 17, 17, 0.48)';
  ctx.fillText(`CGI_ASSET // ${project.slug.toUpperCase()} [ACEScg]`, 18, h - 16);
}

function animateCgiEntrance(targets, yOffset, duration) {
  // Disable CSS transform transition during entrance tween so hover lift & stagger stay clean
  gsap.set('.cgi-card', { transition: 'none' });
  gsap.from(targets, {
    y: yOffset,
    autoAlpha: 0,
    stagger: 0.06,
    duration,
    ease: 'power2.out',
    clearProps: 'transform,opacity,visibility,transition',
  });
}

export default {
  id: 'cgi',
  title: 'CGI & Comp',
  mount({ root, sm }) {
    let currentCategory = 'All';

    const renderProjects = (cat) => {
      const filtered = cat === 'All' ? CGI_PROJECTS : CGI_PROJECTS.filter((p) => p.category === cat);
      return filtered
        .map(
          (p) => `
        <a class="cgi-card" href="/cgi/${p.slug}" data-link>
          <div class="cgi-thumb">
            <canvas class="cgi-thumb-canvas" data-slug="${p.slug}"></canvas>
            <span class="cgi-thumb-badge">${p.category}</span>
            <div class="cgi-thumb-overlay">
              <span class="cgi-thumb-view">View Case Study →</span>
            </div>
          </div>
          <div class="cgi-card-body">
            <div class="cgi-card-meta">
              <span>PROJECT ${p.id}</span>
              <span>${p.year}</span>
            </div>
            <h3>${p.title}</h3>
            <p class="cgi-card-subtitle">${p.subtitle}</p>
            <p>${p.summary}</p>
            <div class="cgi-tags">
              ${p.skills.slice(0, 3).map((s) => `<span class="cgi-tag">${s}</span>`).join('')}
              ${p.skills.length > 3 ? `<span class="cgi-tag">+${p.skills.length - 3}</span>` : ''}
            </div>
          </div>
        </a>`
        )
        .join('');
    };

    root.innerHTML = `
      <div class="about-grid-bg" aria-hidden="true"></div>
      <div class="cgi-container">
        <header class="cgi-header">
          <p class="kicker">Pillar 04 // Commercial 3D · Archviz · Compositing</p>
          <h1>Commercial 3D &amp; LookDev R&amp;D</h1>
          <p class="subtitle">High-fidelity look development, spectral light transport, camera matchmoving, and multi-pass linear compositing across commercial, architectural, and speculative visual projects.</p>
        </header>

        <div class="filter-bar" id="cgi-filters">
          ${CGI_CATEGORIES.map(
            (c) => `<button class="filter-btn ${c === currentCategory ? 'active' : ''}" data-cat="${c}">${c}</button>`
          ).join('')}
        </div>

        <div class="cgi-grid" id="cgi-grid">
          ${renderProjects(currentCategory)}
        </div>
      </div>

      ${renderBackToTopButton('cgi-top-btn')}
    `;

    // Draw procedural canvas visuals for each project card
    const updateCanvases = () => {
      root.querySelectorAll('.cgi-thumb-canvas').forEach((cv) => {
        const slug = cv.dataset.slug;
        const proj = CGI_PROJECTS.find((p) => p.slug === slug);
        if (proj) renderProceduralThumb(cv, proj);
      });
    };
    updateCanvases();

    // Wiring category filters
    root.querySelector('#cgi-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cat]');
      if (!btn) return;
      currentCategory = btn.dataset.cat;
      root.querySelectorAll('.filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
      root.querySelector('#cgi-grid').innerHTML = renderProjects(currentCategory);
      updateCanvases();
      backToTop?.update();
      requestAnimationFrame(() => backToTop?.update());
      animateCgiEntrance('#cgi-grid .cgi-card', 20, 0.35);
    });

    // Flat backdrop matching About page + live thumbnail theme redraw
    scene = new THREE.Scene();
    scene.background = new THREE.Color(getBackdropHex());
    offTheme = onThemeChange((t) => {
      scene?.background.setHex(getBackdropHex(t));
      updateCanvases();
    });

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
    camera.position.set(0, 0, 10);

    const cgiContainer = root.querySelector('.cgi-container');
    backToTop = attachBackToTop(
      root,
      '#cgi-top-btn',
      () => root.querySelector('#cgi-grid') || cgiContainer,
    );

    sm.setView({ scene, camera });

    animateCgiEntrance('.cgi-header, .filter-bar, .cgi-card', 24, 0.5);
  },
  unmount() {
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
