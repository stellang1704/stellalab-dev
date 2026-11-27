import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { getBackdropHex, getTheme, onThemeChange } from '../core/theme.js';

let scene, camera, tl, onMove, offTheme;

const PROJECTS = [
  {
    href: '/lightspace',
    no: '01',
    domain: 'Real-Time Lighting',
    title: 'Hybrid Architectural Lighting',
    text: 'Continuous 4-keyframe uv1 lightmap interpolation + runtime solar irradiance, relative illuminance heatmap, and 1/d² · cos θ validation.',
    icon: `<svg width="52" height="52" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M16 2.8v2M7.4 6.1l1.5 1.5M24.6 6.1l-1.5 1.5M3.8 14.7h2.1M28.2 14.7h-2.1M6.4 21.8l1.8-1.1M25.6 21.8l-1.8-1.1" stroke="var(--icon-highlight)" />
      <path d="M14.3 27a1.7 1.7 0 0 0 3.4 0" fill="var(--bg-surface)" />
      <path d="M11.8 20.5c-1.7-1.3-2.8-3.4-2.8-5.8a7 7 0 1 1 14 0c0 2.4-1.1 4.5-2.8 5.8-.5.4-.7 1-.7 1.6V23h-7v-.9c0-.6-.2-1.2-.7-1.6z" fill="var(--icon-fill)" />
      <path d="M16 23v-5.2m0 0l-2.3-2.3M16 17.8l2.3-2.3" stroke="var(--text-primary)" />
      <rect x="12.5" y="23" width="7" height="2" rx="1" fill="var(--bg-surface)" />
      <rect x="13" y="25" width="6" height="2" rx="1" fill="var(--bg-surface)" />
    </svg>`,
  },
  {
    href: '/spatial-imaging',
    no: '02',
    domain: 'Computational Imaging',
    title: 'Drone Spatial Scanning & Reconstruction',
    text: 'Real-time FloatType depth pass, 4-sector holographic dioramas, 2D Z-depth feed, and RMSE / ΔX·ΔY spans.',
    icon: `<svg width="52" height="52" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 4.7h7M6.5 4.7v3M22 4.7h7M25.5 4.7v3" stroke="var(--icon-highlight)" />
      <path d="M8 9.7h16" />
      <path d="M10.5 13.7l-1.5 5M21.5 13.7l1.5 5" />
      <rect x="5" y="7.7" width="3" height="6" rx="1.2" fill="var(--bg-surface)" />
      <rect x="24" y="7.7" width="3" height="6" rx="1.2" fill="var(--bg-surface)" />
      <rect x="12" y="6.7" width="8" height="9" rx="2" fill="var(--icon-fill)" />
      <circle cx="16" cy="11.2" r="2.4" fill="var(--bg-surface)" stroke="var(--text-primary)" />
      <circle cx="16" cy="11.2" r="0.85" fill="var(--icon-highlight)" stroke="none" />
      <path d="M12.5 19.5a5 5 0 0 0 7 0M10.5 22.1a7.5 7.5 0 0 0 11 0M8.5 24.7a10 10 0 0 0 15 0" stroke="var(--icon-highlight)" />
    </svg>`,
  },
  {
    href: '/robotic-arm',
    no: '03',
    domain: 'Robotic Kinematics',
    title: 'Articulated Robotic Arm',
    text: 'Studio-lit 4-DOF arm on optical breadboard, Float64 FK skeleton & trajectory, selective shell cutaway, and lever-arm HUD.',
    icon: `<svg width="52" height="52" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M13 25l1.2-3.2h5.6L21 25z" fill="var(--bg-surface)" />
      <rect x="8.5" y="25" width="16.5" height="3.2" rx="1.6" fill="var(--icon-fill)" />
      <path d="M8.2 9.4l6.6-5 1.8 4.4-6.4 4.6z" fill="var(--icon-fill)" />
      <path d="M14.5 22.2L5.8 13.8l3.4-3.6 10 7.6z" fill="var(--icon-fill)" />
      <path d="M15.5 4.2a2.4 2.4 0 0 0 0 4.8l6 2.4 1.4-3.4z" fill="var(--icon-fill)" />
      <circle cx="7.5" cy="12" r="2.7" fill="var(--bg-surface)" />
      <circle cx="7.5" cy="12" r="1.05" fill="var(--icon-highlight)" stroke="none" />
      <circle cx="17" cy="20" r="2.7" fill="var(--bg-surface)" />
      <circle cx="17" cy="20" r="1.05" fill="var(--icon-highlight)" stroke="none" />
      <rect x="21.2" y="7.6" width="2.4" height="4.4" rx="0.9" transform="rotate(22 22.4 9.8)" fill="var(--bg-surface)" />
      <path d="M24.2 9.1h2.8l.6 1.7M23 11.7l1.6 2 1.9-.7" stroke="var(--text-primary)" />
    </svg>`,
  },
  {
    href: '/cgi',
    no: '04',
    domain: 'CGI Portfolio',
    title: 'CGI & LookDev Portfolio',
    text: 'Curated production archive spanning real-time game environments, interior & exterior archviz, commercial TVCs, mixed-reality VFX, and LookDev studies.',
    icon: `<svg width="52" height="52" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M13 24v2.5c0 .8-.8 1.5-2 1.5h10c-1.2 0-2-.7-2-1.5V24" fill="var(--bg-surface)" />
      <rect x="3" y="8" width="26" height="16" rx="1.5" fill="var(--bg-surface)" stroke="none" />
      <path d="M6 8H4.5A1.5 1.5 0 0 0 3 9.5v13A1.5 1.5 0 0 0 4.5 24h23a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 27.5 8H26" />
      <path d="M3 20h26" />
      <rect x="15.2" y="21.4" width="1.6" height="1.6" fill="var(--icon-highlight)" stroke="none" />
      <path d="M9.5 20a4 4 0 0 1 1.7-5.5 4.5 4.5 0 0 1 8.8-1 3.8 3.8 0 0 1 2.5 6.5z" fill="var(--icon-fill)" />
      <path d="M13.5 18.2a2.7 2.7 0 0 1 4.6-1.4" stroke="var(--text-primary)" />
      <path d="M16 4v2.2M11 6.2l1.5 1.5M21 6.2l-1.5 1.5" stroke="var(--icon-highlight)" />
      <path d="M7 10v3M5.5 11.5h3M25 10v3M23.5 11.5h3" stroke="var(--text-primary)" />
    </svg>`,
  },
];

const HERO_ARROW = `<svg class="btn-hero-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" /></svg>`;
const KICKER_ARROW = `<svg class="kicker-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8h11M9.5 4l4 4-4 4" /></svg>`;

export default {
  id: 'home',
  title: 'stellalab.dev',
  mount({ root, sm }) {
    root.innerHTML = `
      <section class="hero">
        <p class="kicker"><span>Stella Nguyen // CG Technical Artist ${KICKER_ARROW} Real-Time Graphics &amp; XR</span></p>
        <h1><span>From spatial design &amp; CGI</span> <br class="hero-break" />to real-time graphics &amp; imaging.</h1>
        <p class="lead">Four interactive pillars built with Three.js and GLSL — spanning real-time architectural lighting, depth-based spatial reconstruction, robotic forward kinematics, and production CGI.</p>
        <div class="hero-actions">
          <a class="btn-hero" href="/about" data-link><span class="btn-hero-label">About &amp; Background</span>${HERO_ARROW}</a>
          <a class="btn-hero" href="mailto:stella.ng1704@gmail.com?subject=Inquiry%20%E2%80%94%20STELLALAB.DEV"><span class="btn-hero-label">Email</span>${HERO_ARROW}</a>
          <a class="btn-hero" href="https://github.com/stellang1704" target="_blank" rel="noopener"><span class="btn-hero-label">GitHub</span>${HERO_ARROW}</a>
          <a class="btn-hero" href="/Stella-Nguyen-CV.pdf" target="_blank" rel="noopener"><span class="btn-hero-label">CV</span>${HERO_ARROW}</a>
        </div>
      </section>
      <section class="pillars">
        ${PROJECTS.map(
          (p) => `
          <a class="card" href="${p.href}" data-link>
            <div class="card-icon">${p.icon}</div>
            <span class="alloc">${p.no} // ${p.domain}</span>
            <h3>${p.title}</h3>
            <p>${p.text}</p>
            <div class="bar"><i></i></div>
          </a>`
        ).join('')}
      </section>`;

    const bgHex = getBackdropHex();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);
    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 9);

    // Tech-Art point field around an articulated geometric core
    const N = 4200;
    const pos = new Float32Array(N * 3);
    const darkCol = new Float32Array(N * 3);
    const lightCol = new Float32Array(N * 3);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 2.8;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.65, r * Math.sin(ph) * Math.sin(th)], i * 3);
      c.setHSL(0.72 + Math.random() * 0.1, 0.78, 0.56);
      darkCol.set([c.r, c.g, c.b], i * 3);
      const shade = 0.22 + Math.random() * 0.34;
      lightCol.set([shade, shade, shade], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const colorAttr = new THREE.BufferAttribute(new Float32Array(lightCol), 3);
    g.setAttribute('color', colorAttr);
    const pointsMat = new THREE.PointsMaterial({ size: 0.028, vertexColors: true, transparent: true, opacity: 0.85 });
    const points = new THREE.Points(g, pointsMat);

    const coreMat = new THREE.MeshStandardMaterial({ color: 0x1e1c28, roughness: 0.25, metalness: 0.85, flatShading: true });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), coreMat);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.35 });
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(core.geometry), wireMat);
    wire.scale.setScalar(1.06);

    const group = new THREE.Group();
    group.add(points, core, wire);
    group.position.set(2.6, 0.45, 0);
    scene.add(group);

    const hemi = new THREE.HemisphereLight(0x826df6, 0x141416, 0.8);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xa899fa, 2.5);
    key.position.set(4, 5, 3);
    scene.add(key);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      const hex = getBackdropHex(theme);
      scene.background.setHex(hex);
      scene.fog.color.setHex(hex);
      colorAttr.array.set(dark ? darkCol : lightCol);
      colorAttr.needsUpdate = true;
      coreMat.color.setHex(dark ? 0x1e1c28 : 0xf0f0f2);
      coreMat.metalness = dark ? 0.85 : 0.12;
      coreMat.roughness = dark ? 0.25 : 0.55;
      wireMat.color.setHex(dark ? 0x826df6 : 0x222226);
      wireMat.opacity = dark ? 0.35 : 0.22;
      pointsMat.opacity = dark ? 0.85 : 0.55;
      hemi.color.setHex(dark ? 0x826df6 : 0xffffff);
      hemi.groundColor.setHex(dark ? 0x141416 : 0xd4d4d8);
      hemi.intensity = dark ? 0.8 : 1.5;
      key.color.setHex(dark ? 0xa899fa : 0xffffff);
      key.intensity = dark ? 2.5 : 1.8;
    };
    syncSceneTheme(getTheme());
    offTheme = onThemeChange(syncSceneTheme);

    // Disable CSS transform transition during entrance tween so GSAP owns y-interpolation cleanly
    gsap.set('.card', { transition: 'none' });
    tl = gsap.timeline();
    tl.from(camera.position, { z: 15, duration: 2.0, ease: 'power3.out' })
      .from(group.rotation, { y: -1.5, duration: 2.0, ease: 'power3.out' }, 0)
      .from('.card', {
        y: 28,
        autoAlpha: 0,
        stagger: 0.08,
        duration: 0.6,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility,transition',
      }, 0.25);

    const mouse = { x: 0, y: 0 };
    onMove = (e) => {
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener('pointermove', onMove);

    sm.setView({
      scene,
      camera,
      update(dt) {
        group.rotation.y += dt * 0.12;
        points.rotation.y -= dt * 0.05;
        camera.position.x += (mouse.x * 1.2 - camera.position.x) * 0.04;
        camera.position.y += (-mouse.y * 0.8 - camera.position.y) * 0.04;
        camera.lookAt(1.2, 0, 0);
      },
    });
  },
  unmount() {
    tl?.kill();
    offTheme?.();
    offTheme = null;
    window.removeEventListener('pointermove', onMove);
    if (scene) {
      disposeObject(scene);
      scene = camera = null;
    }
  },
};
