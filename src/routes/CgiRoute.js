import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { CGI_PROJECTS, CGI_CATEGORIES } from '../data/cgiProjects.js';

let scene, camera, gridGroup;

/**
 * Procedural canvas thumbnail generator creating distinctive Tech-Art visuals
 * for each CGI project category (wireframe, PBR reflectance, caustics, normal maps).
 */
function renderProceduralThumb(canvas, project) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0D0D11');
  bg.addColorStop(1, '#1A1824');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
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
  const accent = project.accent || '#826DF6';
  ctx.save();
  ctx.translate(w / 2, h / 2);

  if (project.slug === 'core-axis') {
    // Sci-fi hard surface facet wireframe & core
    ctx.strokeStyle = accent;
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
    // Glowing central core
    const glow = ctx.createRadialGradient(0, 0, 5, 0, 0, 60);
    glow.addColorStop(0, '#FFFFFF');
    glow.addColorStop(0.3, accent);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
  } else if (project.slug === 'glass-horizon') {
    // Architectural perspective vanishing lines & sunlight ray bands
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(168, 153, 250, 0.4)';
    for (let i = -140; i <= 140; i += 28) {
      ctx.beginPath();
      ctx.moveTo(-w / 2, i * 1.2);
      ctx.lineTo(w / 2, -i * 0.8);
      ctx.stroke();
    }
    const ray = ctx.createLinearGradient(-100, -100, 150, 150);
    ray.addColorStop(0, 'rgba(255, 230, 180, 0.35)');
    ray.addColorStop(0.5, 'rgba(130, 109, 246, 0.2)');
    ray.addColorStop(1, 'transparent');
    ctx.fillStyle = ray;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  } else if (project.slug === 'aura-kinetic') {
    // Chronograph concentric gear circles & balance wheel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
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
      ctx.strokeStyle = r % 32 === 0 ? '#6FD3FF' : 'rgba(130, 109, 246, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.3, r * 0.8, Math.PI / 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Prism dispersion wave ribbons
    for (let i = -3; i <= 3; i++) {
      ctx.strokeStyle = i % 2 === 0 ? accent : '#6FD3FF';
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-15, 0); ctx.lineTo(15, 0);
  ctx.moveTo(0, -15); ctx.lineTo(0, 15);
  ctx.stroke();

  ctx.restore();

  // Technical footer tag in canvas
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.fillText(`CGI_ASSET // ${project.slug.toUpperCase()} [ACEScg]`, 18, h - 16);
}

export default {
  id: 'cgi',
  title: '04 · CGI & Compositing',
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
      <div class="cgi-container">
        <header class="cgi-header">
          <p class="kicker">Pillar 04 · Commercial 3D · Archviz · Compositing</p>
          <h1>CGI &amp; Compositing R&amp;D</h1>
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
      gsap.from('#cgi-grid .cgi-card', {
        y: 20,
        autoAlpha: 0,
        stagger: 0.06,
        duration: 0.35,
        ease: 'power2.out',
      });
    });

    // 3D Background scene: Prismatic architectural light shards
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);
    scene.fog = new THREE.FogExp2(0x141416, 0.018);

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 14);

    gridGroup = new THREE.Group();
    const planeGeo = new THREE.PlaneGeometry(32, 32, 24, 24);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x826df6,
      wireframe: true,
      transparent: true,
      opacity: 0.09,
    });
    const gridMesh = new THREE.Mesh(planeGeo, wireMat);
    gridMesh.rotation.x = -Math.PI / 2.3;
    gridMesh.position.set(0, -5, -4);
    gridGroup.add(gridMesh);

    // Subtle floating geometric light prism
    const prismGeo = new THREE.OctahedronGeometry(2.4, 0);
    const prismMat = new THREE.MeshStandardMaterial({
      color: 0x24242e,
      roughness: 0.2,
      metalness: 0.8,
      wireframe: true,
    });
    const prism = new THREE.Mesh(prismGeo, prismMat);
    prism.position.set(6.5, 1, -2);
    gridGroup.add(prism);

    const light1 = new THREE.DirectionalLight(0x826df6, 2.0);
    light1.position.set(5, 10, 8);
    scene.add(light1);
    scene.add(new THREE.AmbientLight(0x141418, 1.5));
    scene.add(gridGroup);

    sm.setView({
      scene,
      camera,
      update(dt) {
        prism.rotation.y += dt * 0.2;
        prism.rotation.x += dt * 0.1;
        gridMesh.rotation.z += dt * 0.015;
      },
    });

    gsap.from('.cgi-header, .filter-bar, .cgi-card', {
      y: 24,
      autoAlpha: 0,
      stagger: 0.06,
      duration: 0.5,
      ease: 'power2.out',
    });
  },
  unmount() {
    if (scene) {
      disposeObject(scene);
      scene = camera = gridGroup = null;
    }
  },
};
