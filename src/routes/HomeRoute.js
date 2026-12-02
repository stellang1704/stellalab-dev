import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';
import { attachBackToTop, renderBackToTopButton } from '../core/backToTop.js';
import { getBackdropHex, getTheme, onThemeChange } from '../core/theme.js';
import { CURSOR_FIELD, createCursorField, stepCursorField } from '../three/pointCursorField.js';

const HOME_CURSOR_FIELD = {
  ...CURSOR_FIELD,
  radius: CURSOR_FIELD.radius * 0.72,
  reachJitter: 0.68,
  push: CURSOR_FIELD.push * 0.5,
  swirl: CURSOR_FIELD.swirl * 0.5,
  drag: CURSOR_FIELD.drag * 0.5,
};

let scene, camera, tl, onMove, onLeave, offTheme, backToTop;

const PROJECTS = [
  {
    href: '/lightspace',
    no: '01',
    domain: 'Real-Time Lighting',
    title: 'Hybrid Architectural Lighting',
    text: '4-state uv1 lightmap switching + runtime solar irradiance, 3-mode & WebXR VR tour, relative illuminance heatmap, and 1/d² · cos θ validation.',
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
    text: 'Real-time FloatType depth pass, 4-sector maquette dioramas, 2D Z-depth feed, and RMSE / ΔX·ΔY spans.',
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
    text: 'Studio-lit 4-DOF arm on optical breadboard, Float64 FK/IK skeleton & trajectory, cutaway view, and static-moment HUD.',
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
    domain: 'Production CGI',
    title: 'LookDev & Visual Archive',
    text: 'Curated production archive spanning real-time game environments, interior & exterior archviz, commercial TVCs, mixed-reality VFX, and real-time asset breakdowns.',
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

const HERO_ARROW = `<svg class="btn-hero-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11.5L11.5 4.5M6 4.5h5.5V10" /></svg>`;
const KICKER_ARROW = `<svg class="kicker-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8h11M9.5 4l4 4-4 4" /></svg>`;

export default {
  id: 'home',
  title: 'stellalab.dev',
  mount({ root, sm }) {
    root.innerHTML = `
      <section class="hero">
        <p class="kicker"><span>Stella Nguyen // 3D/CG Generalist ${KICKER_ARROW} Real-Time Graphics &amp; XR</span></p>
        <h1><span>From spatial design &amp; CGI</span> <br class="hero-break" />to real-time graphics &amp; imaging.</h1>
        <p class="lead">Four interactive pillars built with Three.js and GLSL — spanning real-time architectural lighting, depth-based spatial reconstruction, robotic FK/IK kinematics, and production CGI.</p>
        <div class="hero-actions">
          <a class="btn-hero" href="/about" data-link><span class="btn-hero-label">About</span>${HERO_ARROW}</a>
          <a class="btn-hero" href="mailto:stella.ng1704@gmail.com?subject=Inquiry%20%E2%80%94%20STELLALAB.DEV"><span class="btn-hero-label">Email</span>${HERO_ARROW}</a>
          <a class="btn-hero" href="https://github.com/stellang1704/stellalab-dev" target="_blank" rel="noopener"><span class="btn-hero-label">GitHub</span>${HERO_ARROW}</a>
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
      </section>
      ${renderBackToTopButton('home-top-btn')}`;
    backToTop = attachBackToTop(root, '#home-top-btn', () => root.querySelector('.pillars'));

    const bgHex = getBackdropHex();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);
    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 9);

    // Tech-Art interactive point field around a Stella Octangula branding core
    const N = 4200;
    const pos = new Float32Array(N * 3);
    const darkCol = new Float32Array(N * 3);
    const lightCol = new Float32Array(N * 3);
    const phase = new Float32Array(N);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 2.8;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.65, r * Math.sin(ph) * Math.sin(th)], i * 3);
      phase[i] = Math.random() * Math.PI * 2;
      // Match canonical blue-violet / periwinkle accent (#6346E8 / #826DF6, hue ~240–255°), avoiding pink-magenta
      c.setHSL(0.665 + Math.random() * 0.045, 0.80, 0.60);
      darkCol.set([c.r, c.g, c.b], i * 3);
      const shade = 0.16 + Math.random() * 0.20;
      lightCol.set([shade * 0.9, shade * 0.92, shade * 1.15], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const colorAttr = new THREE.BufferAttribute(new Float32Array(lightCol), 3);
    g.setAttribute('color', colorAttr);
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const field = createCursorField(N);
    const offsetAttr = new THREE.BufferAttribute(field.offset, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aOffset', offsetAttr);
    const glowAttr = new THREE.BufferAttribute(field.glow, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aGlow', glowAttr);

    // Depth ramp for the cursor, built only from the site palette (near → far), set per theme below.
    const depthRamp = Array.from({ length: 5 }, () => new THREE.Color());
    const setDepthRamp = (hexes) => hexes.forEach((hex, i) => depthRamp[i].setHex(hex));

    const pointsUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uBaseSize: { value: 18.0 },
      uOpacity: { value: 0.85 },
      uRamp: { value: depthRamp },
    };
    const pointsMat = new THREE.ShaderMaterial({
      uniforms: pointsUniforms,
      vertexShader: `
        attribute vec3 color;
        attribute float aPhase;
        attribute vec3 aOffset;
        attribute float aGlow;
        uniform vec3 uRamp[5];
        varying vec3 vDepthColor;
        varying float vScan;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uBaseSize;
        varying vec3 vColor;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vec3 radialDir = normalize(position + vec3(1e-5));
          worldPos.xyz += radialDir * (sin(uTime * 0.85 + aPhase) * 0.035);

          // Pointer displacement, simulated per point in pointCursorField.js
          worldPos.xyz += aOffset;

          vec4 mvPos = viewMatrix * worldPos;
          gl_Position = projectionMatrix * mvPos;
          // Colour by depth along the optical axis, from the near to the far end of the ramp (4 to 14 units).
          float farness = clamp((-mvPos.z - 4.0) / 10.0, 0.0, 1.0);
          int stop = int(min(floor(farness * 4.0), 3.0));
          vDepthColor = mix(uRamp[stop], uRamp[stop + 1], farness * 4.0 - float(stop));
          vScan = smoothstep(0.12, 0.7, aGlow);
          gl_PointSize = uBaseSize * uPixelRatio * (1.0 + vScan * 0.55) / max(-mvPos.z, 1.0);
          vColor = color;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying vec3 vDepthColor;
        varying float vScan;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.14, d) * mix(uOpacity, 1.0, vScan);
          vec3 col = mix(vColor, vDepthColor, vScan);
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const points = new THREE.Points(g, pointsMat);

    // Stella Octangula (interlocked star-tetrahedra) + precision optical calibration rings
    const tetGeo = new THREE.TetrahedronGeometry(1.62, 0);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x1e1c28, roughness: 0.24, metalness: 0.86, flatShading: true });
    const edgeGeo = new THREE.EdgesGeometry(tetGeo);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.45 });

    const tetGroupA = new THREE.Group();
    const wireA = new THREE.LineSegments(edgeGeo, wireMat);
    wireA.scale.setScalar(1.045);
    tetGroupA.add(new THREE.Mesh(tetGeo, coreMat), wireA);

    const tetGroupB = new THREE.Group();
    const wireB = new THREE.LineSegments(edgeGeo, wireMat);
    wireB.scale.setScalar(1.045);
    tetGroupB.add(new THREE.Mesh(tetGeo, coreMat), wireB);
    tetGroupB.rotation.set(0, Math.PI / 2, 0);

    const ringMat = new THREE.LineBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.28 });
    const ringGeo1 = new THREE.EdgesGeometry(new THREE.TorusGeometry(2.1, 0.008, 6, 96));
    const ring1 = new THREE.LineSegments(ringGeo1, ringMat);
    ring1.rotation.set(1.22, 0.12, 0.24);
    const ring2 = new THREE.LineSegments(ringGeo1, ringMat);
    ring2.scale.setScalar(1.10);
    ring2.rotation.set(1.26, -0.12, -0.24);

    const stellaCore = new THREE.Group();
    stellaCore.add(tetGroupA, tetGroupB);
    stellaCore.rotation.set(0.46, -0.68, 0.24);
    stellaCore.position.set(3.65, 0.78, 0);

    const ringsGroup = new THREE.Group();
    ringsGroup.add(ring1, ring2);
    ringsGroup.position.copy(stellaCore.position);

    points.position.set(2.6, 0.45, 0);
    let isWideViewport = true;
    let isDarkTheme = getTheme() === 'dark';
    const syncPointSize = () => {
      pointsUniforms.uBaseSize.value = (isDarkTheme ? 15.0 : 18.5) * (isWideViewport ? 1.0 : 0.84);
    };
    const syncHeroScale = (w = window.innerWidth, h = window.innerHeight) => {
      isWideViewport = w > h || w >= 900;
      const s = isWideViewport ? 1.5 : 1.0;
      const x = isWideViewport ? 3.65 : 2.6;
      const y = isWideViewport ? 0.78 : 0.6;
      stellaCore.scale.setScalar(s);
      stellaCore.position.set(x, y, 0);
      ringsGroup.scale.setScalar(s);
      ringsGroup.position.set(x, y, 0);
      syncPointSize();
    };
    syncHeroScale();
    scene.add(points, stellaCore, ringsGroup);

    const hemi = new THREE.HemisphereLight(0xd4d4dc, 0x16161a, 1.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xf2f0ff, 2.4);
    key.position.set(4, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xa899fa, 1.2);
    rim.position.set(-4, -2, -3);
    scene.add(rim);

    const syncSceneTheme = (theme) => {
      const dark = theme === 'dark';
      const hex = getBackdropHex(theme);
      scene.background.setHex(hex);
      scene.fog.color.setHex(hex);
      colorAttr.array.set(dark ? darkCol : lightCol);
      colorAttr.needsUpdate = true;
      coreMat.color.setHex(dark ? 0x45454d : 0xf0f0f2);
      coreMat.emissive.setHex(0x000000);
      coreMat.emissiveIntensity = 0;
      coreMat.metalness = dark ? 0.24 : 0.14;
      coreMat.roughness = dark ? 0.44 : 0.52;
      wireMat.color.setHex(dark ? 0x9c88ff : 0x222226);
      wireMat.opacity = dark ? 0.56 : 0.26;
      ringMat.color.setHex(dark ? 0xa899fa : 0x826df6);
      ringMat.opacity = dark ? 0.26 : 0.18;
      isDarkTheme = dark;
      syncPointSize();
      pointsUniforms.uOpacity.value = dark ? 0.62 : 0.64;
      // Soft lavender-violet to cyan in both themes so light mode blends gently into the bright backdrop
      if (dark) setDepthRamp([0xd9d2ff, 0xa899fa, 0x826df6, 0x7a8ff7, 0x6fd3ff]);
      else setDepthRamp([0xb8acff, 0x9b8bf8, 0x826df6, 0x7a96f7, 0x67c8f5]);
      hemi.color.setHex(dark ? 0xe4e4ea : 0xffffff);
      hemi.groundColor.setHex(dark ? 0x36363e : 0xd4d4d8);
      hemi.intensity = dark ? 1.35 : 1.5;
      key.color.setHex(dark ? 0xf6f6fa : 0xffffff);
      key.intensity = dark ? 2.6 : 1.8;
      rim.color.setHex(dark ? 0xdcdce6 : 0xffffff);
      rim.intensity = dark ? 1.45 : 0.45;
    };
    syncSceneTheme(getTheme());
    offTheme = onThemeChange(syncSceneTheme);

    // Keep 3D StellaCore running as background; defer UI stagger reveal until loader finishes
    gsap.set('.card', { transition: 'none' });
    gsap.set('.hero > *, .card', { y: 24, autoAlpha: 0 });

    const mouse = { x: 0, y: 0 };
    const ndc = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const cursor = new THREE.Vector3();
    const lastCursor = new THREE.Vector3();
    const motion = new THREE.Vector3();
    const velocity = new THREE.Vector3();
    let restart = true;
    let hover = 0;
    let hoverTarget = 0;
    // Seconds since the pointer was last over the page. The springs and the mark settle within four,
    // after which nothing is simulated or uploaded: touch screens never leave that state.
    const SETTLE_SECONDS = 4;
    let awaySeconds = SETTLE_SECONDS;

    onMove = (e) => {
      if (e.pointerType === 'touch') return;
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
      ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      // A pointer that just arrived starts where it is, without sweeping in from its old position.
      if (hoverTarget === 0 && hover < 0.05) {
        pointer.copy(ndc);
        motion.set(0, 0, 0);
        restart = true;
      }
      hoverTarget = 1;
    };
    onLeave = () => {
      hoverTarget = 0;
    };
    window.addEventListener('pointermove', onMove);
    // pointerleave does not bubble, so leaving the window is only reported on the root element.
    document.documentElement.addEventListener('pointerleave', onLeave);

    sm.setView({
      scene,
      camera,
      resize: (w, h) => syncHeroScale(w, h),
      update(dt, t) {
        pointsUniforms.uTime.value += dt;
        pointsUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
        stellaCore.rotation.x += dt * 0.07;
        stellaCore.rotation.y += dt * 0.11;
        stellaCore.rotation.z = 0.24 + Math.sin(t * 0.25) * 0.16;
        points.rotation.y += dt * 0.05;
        ring1.rotation.x = 1.22 + Math.sin(t * 0.35) * 0.14;
        ring1.rotation.y += dt * 0.12;
        ring2.rotation.x = 1.26 + Math.cos(t * 0.30) * 0.14;
        ring2.rotation.y -= dt * 0.10;
        camera.position.x += (mouse.x * 0.6 - camera.position.x) * 0.04;
        camera.position.y += (-mouse.y * 0.4 - camera.position.y) * 0.04;
        camera.lookAt(1.2, 0, 0);

        // Exponential easing keeps the response identical at any frame rate.
        hover += (hoverTarget - hover) * (1 - Math.exp(-dt * 5));
        awaySeconds = hoverTarget > 0 ? 0 : awaySeconds + dt;
        if (awaySeconds >= SETTLE_SECONDS) return;
        pointer.lerp(ndc, 1 - Math.exp(-dt * 14));
        camera.updateMatrixWorld();
        raycaster.setFromCamera(pointer, camera);
        if (dt > 0 && raycaster.ray.intersectPlane(hitPlane, cursor)) {
          if (restart) lastCursor.copy(cursor);
          restart = false;
          velocity.subVectors(cursor, lastCursor).divideScalar(dt);
          motion.lerp(velocity, 1 - Math.exp(-dt * 10));
          lastCursor.copy(cursor);
        }
        points.updateMatrixWorld();
        stepCursorField(field, dt, {
          points: pos, matrix: points.matrixWorld.elements, ray: raycaster.ray, motion, hover,
          focus: raycaster.ray.origin.distanceTo(lastCursor),
        }, HOME_CURSOR_FIELD);
        offsetAttr.needsUpdate = true;
        glowAttr.needsUpdate = true;
      },
    });
  },
  onReveal(reducedMotion = false) {
    tl?.kill();
    tl = gsap.to('.hero > *, .card', {
      y: 0,
      autoAlpha: 1,
      stagger: reducedMotion ? 0 : 0.06,
      duration: reducedMotion ? 0 : 0.5,
      ease: 'power2.out',
      clearProps: 'transform,opacity,visibility,transition',
    });
  },
  unmount() {
    tl?.kill();
    backToTop?.destroy();
    backToTop = null;
    offTheme?.();
    offTheme = null;
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    if (scene) {
      disposeObject(scene);
      scene = camera = null;
    }
  },
};
