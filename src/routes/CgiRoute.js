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

  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (dark) {
    bg.addColorStop(0, '#0D0E14');
    bg.addColorStop(1, '#191826');
  } else {
    bg.addColorStop(0, '#F6F7FA');
    bg.addColorStop(1, '#E6E8F0');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle backdrop grid
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(17, 17, 17, 0.05)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 0; y < h; y += 40) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  const accent = dark ? (project.accent || '#826DF6') : '#6346E8';
  const ink = dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(17, 17, 17, 0.22)';
  const inkStrong = dark ? '#E6ECFF' : '#161822';
  const fillSoft = dark ? 'rgba(130, 109, 246, 0.14)' : 'rgba(99, 70, 232, 0.10)';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  if (project.slug === 'core-axis') {
    // Stylized floating game sanctuary: stepped isometric island, citadel keep & orbiting mana crystals
    const iso = (x, y, z) => [x - y, (x + y) * 0.5 - z];
    const drawPrism = (cx, cy, cz, rx, ry, rz, fill, stroke) => {
      const p0 = iso(cx, cy, cz + rz);
      const p1 = iso(cx + rx, cy, cz + rz);
      const p2 = iso(cx + rx, cy + ry, cz + rz);
      const p3 = iso(cx, cy + ry, cz + rz);
      const b1 = iso(cx + rx, cy, cz);
      const b2 = iso(cx + rx, cy + ry, cz);
      const b3 = iso(cx, cy + ry, cz);
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(...p0); ctx.lineTo(...p1); ctx.lineTo(...p2); ctx.lineTo(...p3); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(...p1); ctx.lineTo(...b1); ctx.lineTo(...b2); ctx.lineTo(...p2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(...p3); ctx.lineTo(...p2); ctx.lineTo(...b2); ctx.lineTo(...b3); ctx.closePath();
      ctx.fill(); ctx.stroke();
    };
    drawPrism(-90, -70, -24, 180, 140, 26, fillSoft, accent);
    drawPrism(-55, -35, 2, 110, 85, 36, dark ? 'rgba(111, 211, 255, 0.14)' : 'rgba(17, 17, 17, 0.08)', inkStrong);
    drawPrism(-24, -14, 38, 46, 46, 54, fillSoft, accent);
    // Floating low-poly crystal shards
    [[-125, -45, 28], [118, -32, 34], [95, 58, 22]].forEach(([sx, sy, sr]) => {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr * 0.7);
      ctx.lineTo(sx + sr * 0.42, sy);
      ctx.lineTo(sx, sy + sr * 0.7);
      ctx.lineTo(sx - sr * 0.42, sy);
      ctx.closePath();
      ctx.globalAlpha = 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  } else if (project.slug === 'glass-horizon') {
    // Double-height sunlit penthouse: curtain wall mullions, daylight beam, mezzanine & reflection
    const beam = ctx.createLinearGradient(-180, -140, 160, 140);
    beam.addColorStop(0, dark ? 'rgba(168, 153, 250, 0.28)' : 'rgba(99, 70, 232, 0.16)');
    beam.addColorStop(0.55, dark ? 'rgba(111, 211, 255, 0.12)' : 'rgba(99, 70, 232, 0.06)');
    beam.addColorStop(1, 'transparent');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-220, -140); ctx.lineTo(-40, -140); ctx.lineTo(200, 130); ctx.lineTo(-120, 130);
    ctx.closePath();
    ctx.fill();

    // Floor-to-ceiling window frame & vertical mullions
    ctx.strokeStyle = inkStrong;
    ctx.lineWidth = 2;
    ctx.strokeRect(-190, -110, 380, 220);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    for (let x = -114; x <= 114; x += 76) {
      ctx.beginPath(); ctx.moveTo(x, -110); ctx.lineTo(x, 110); ctx.stroke();
    }
    // Mezzanine overhang & interior perspective floor lines
    ctx.fillStyle = fillSoft;
    ctx.fillRect(-190, -110, 210, 42);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(-190, -110, 210, 42);
    ctx.beginPath();
    ctx.moveTo(-190, 62); ctx.lineTo(190, 62);
    ctx.moveTo(-114, 62); ctx.lineTo(-220, 140);
    ctx.moveTo(114, 62); ctx.lineTo(220, 140);
    ctx.stroke();
  } else if (project.slug === 'echoes-of-nature') {
    // Hillside cantilevered villa + rolling contour hills + reflecting pool + trees
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = i === 1 ? accent : ink;
      ctx.lineWidth = i === 1 ? 1.8 : 1.2;
      ctx.beginPath();
      const baseY = -36 + i * 22;
      for (let x = -w / 2; x <= w / 2; x += 12) {
        const y = baseY - Math.sin(x * 0.011 + i * 0.8) * 20 - Math.cos(x * 0.005) * 10;
        x === -w / 2 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Modern cantilevered pavilion
    ctx.fillStyle = fillSoft;
    ctx.strokeStyle = inkStrong;
    ctx.lineWidth = 2;
    ctx.fillRect(-105, -24, 175, 42);
    ctx.strokeRect(-105, -24, 175, 42);
    ctx.fillRect(-45, -62, 145, 38);
    ctx.strokeRect(-45, -62, 145, 38);
    // Stylized botanical trees
    [[-150, 8, 22], [142, 4, 26], [176, 16, 17]].forEach(([tx, ty, tr]) => {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(tx, ty - tr * 0.5, tr, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx, ty + tr * 0.4); ctx.lineTo(tx, ty + tr * 1.1); ctx.stroke();
    });
    // Calm pool reflection lines
    ctx.strokeStyle = dark ? 'rgba(110, 231, 183, 0.45)' : 'rgba(99, 70, 232, 0.35)';
    ctx.lineWidth = 1.4;
    for (let ry = 42; ry <= 94; ry += 16) {
      const span = 128 - (ry - 42) * 1.2;
      ctx.beginPath(); ctx.moveTo(-span, ry); ctx.lineTo(span, ry); ctx.stroke();
    }
  } else if (project.slug === 'synthetic-visions') {
    // Commercial product packshot: overhead studio softbox, hero hardware chassis & specular rim
    ctx.fillStyle = dark ? 'rgba(196, 181, 253, 0.14)' : 'rgba(99, 70, 232, 0.10)';
    ctx.fillRect(-95, -124, 190, 14);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(-95, -124, 190, 14);
    // Studio light cone
    const cone = ctx.createLinearGradient(0, -110, 0, 100);
    cone.addColorStop(0, dark ? 'rgba(196, 181, 253, 0.24)' : 'rgba(99, 70, 232, 0.16)');
    cone.addColorStop(1, 'transparent');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(-95, -110); ctx.lineTo(95, -110); ctx.lineTo(175, 105); ctx.lineTo(-175, 105);
    ctx.closePath();
    ctx.fill();
    // Precision product enclosure + glass lens bay
    ctx.fillStyle = fillSoft;
    ctx.strokeStyle = inkStrong;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-72, -52, 144, 126, 12);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath(); ctx.arc(0, 10, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 10, 18, -Math.PI * 0.8, -Math.PI * 0.15); ctx.stroke();
    // Turntable pedestal ellipse
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 88, 126, 22, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (project.slug === 'between-worlds') {
    // Mixed-Reality / FOOH: live-action perspective street + giant levitating CG torus + shadow catcher
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.3;
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 22, -26); ctx.lineTo(i * 105, h / 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-w / 2, -26); ctx.lineTo(w / 2, -26); ctx.stroke();
    // Matched ground shadow catcher ellipse
    ctx.fillStyle = dark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(17, 17, 17, 0.16)';
    ctx.beginPath(); ctx.ellipse(0, 74, 88, 22, 0, 0, Math.PI * 2); ctx.fill();
    // Levitating CG hero ring / portal
    const grad = ctx.createRadialGradient(0, -28, 12, 0, -28, 84);
    grad.addColorStop(0, dark ? 'rgba(111, 211, 255, 0.35)' : 'rgba(99, 70, 232, 0.22)');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, -28, 84, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = inkStrong;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(0, -28, 66, 66, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(0, -28, 92, 34, -Math.PI / 8, 0, Math.PI * 2); ctx.stroke();
  } else {
    // Beneath the surface: a smooth tile lifted off the triangle mesh underneath it
    const iso = (u, v, z) => [(u - v) * 140, (u + v) * 70 - z];
    const trace = (points) => {
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
      ctx.closePath();
    };
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const cells = 4;
    // Mesh vertices rise gently towards the middle and stay flat along the edges.
    const vertex = (i, j) => iso(i / cells - 0.5, j / cells - 0.5, -46 + 26 * Math.sin((Math.PI * i) / cells) * Math.sin((Math.PI * j) / cells));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.3;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        trace([vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1)]);
        ctx.stroke();
        trace([vertex(i, j), vertex(i + 1, j + 1), vertex(i, j + 1)]);
        ctx.stroke();
      }
    }
    // Guides showing where the surface was lifted from
    ctx.strokeStyle = ink;
    ctx.setLineDash([4, 6]);
    corners.forEach(([u, v]) => {
      ctx.beginPath(); ctx.moveTo(...iso(u, v, -46)); ctx.lineTo(...iso(u, v, 58)); ctx.stroke();
    });
    ctx.setLineDash([]);
    trace(corners.map(([u, v]) => iso(u, v, 58)));
    ctx.fillStyle = fillSoft;
    ctx.fill();
    ctx.strokeStyle = inkStrong;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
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
  title: 'CGI Portfolio',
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
      <div class="cgi-dot-bg" aria-hidden="true"></div>
      <div class="cgi-container">
        <header class="cgi-header">
          <p class="kicker">Pillar 04 // CGI Portfolio · Archviz · Mixed-Reality</p>
          <h1>CGI &amp; LookDev Portfolio</h1>
          <p class="subtitle">A curated archive of production CGI, real-time environments, architectural visualization, commercial TVCs, mixed-reality integration, and real-time asset breakdowns.</p>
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

    gsap.set('.cgi-header, .filter-bar, .cgi-card', { y: 24, autoAlpha: 0, transition: 'none' });
  },
  onReveal(reducedMotion = false) {
    gsap.to('.cgi-header, .filter-bar, .cgi-card', {
      y: 0,
      autoAlpha: 1,
      stagger: reducedMotion ? 0 : 0.06,
      duration: reducedMotion ? 0 : 0.5,
      ease: 'power2.out',
      clearProps: 'transform,opacity,visibility,transition',
    });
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
