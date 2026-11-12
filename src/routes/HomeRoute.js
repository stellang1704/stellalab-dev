import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';

let scene, camera, tl, onMove;

const PROJECTS = [
  {
    href: '/lightspace',
    no: '01',
    domain: 'Real-Time Lighting',
    title: 'Hybrid Architectural Lighting',
    text: 'Decoupled uv1 precomputed GI + runtime solar irradiance, relative illuminance heatmap, and 1/d² · cos θ validation.',
  },
  {
    href: '/spatial-imaging',
    no: '02',
    domain: 'Computational Imaging',
    title: 'Drone Spatial Scanning & Reconstruction',
    text: 'FloatType optical depth pass, direct OpenGL camera-space back-projection, calibration plane RMSE and ΔX/ΔY spans.',
  },
  {
    href: '/robotic-arm',
    no: '03',
    domain: 'Robotic Kinematics',
    title: 'Articulated Robotic Arm',
    text: 'Pure-JS homogeneous FK matrix chain verified against scene graph matrixWorld, GPU clipping planes, part picking HUD.',
  },
  {
    href: '/cgi',
    no: '04',
    domain: 'CGI & Compositing',
    title: 'Commercial 3D & LookDev R&D',
    text: 'High-fidelity look development, spectral light transport, camera matchmoving, and multi-pass ACES linear compositing.',
  },
];

export default {
  id: 'home',
  title: 'Interactive 3D · Real-Time Graphics · Computational Imaging',
  mount({ root, sm }) {
    root.innerHTML = `
      <section class="hero">
        <p class="kicker">Tech-Art Engineering &amp; Computational Graphics Lab</p>
        <h1><span>From spatial design &amp; CGI</span><br/>to real-time graphics &amp; imaging.</h1>
        <p class="lead">Four technical pillars engineered with Three.js, custom GLSL shaders, and linear-space validation — bridging physical light transport, camera geometry, articulated kinematics, and production CGI.</p>
      </section>
      <section class="pillars">
        ${PROJECTS.map(
          (p) => `
          <a class="card" href="${p.href}" data-link>
            <span class="alloc">${p.no} // ${p.domain}</span>
            <h3>${p.title}</h3>
            <p>${p.text}</p>
            <div class="bar"><i></i></div>
          </a>`
        ).join('')}
      </section>`;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);
    scene.fog = new THREE.FogExp2(0x141416, 0.045);
    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 9);

    // Tech-Art point field around an articulated geometric core
    const N = 4200;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 2.8;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.65, r * Math.sin(ph) * Math.sin(th)], i * 3);
      // Electric violet to periwinkle gradient
      c.setHSL(0.72 + Math.random() * 0.1, 0.75, 0.62);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(
      g,
      new THREE.PointsMaterial({ size: 0.028, vertexColors: true, transparent: true, opacity: 0.85 })
    );

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6, 1),
      new THREE.MeshStandardMaterial({ color: 0x1e1c28, roughness: 0.25, metalness: 0.85, flatShading: true })
    );
    const wire = new THREE.LineSegments(
      new THREE.WireframeGeometry(core.geometry),
      new THREE.LineBasicMaterial({ color: 0x826df6, transparent: true, opacity: 0.35 })
    );
    wire.scale.setScalar(1.06);

    const group = new THREE.Group();
    group.add(points, core, wire);
    group.position.x = 2.6;
    scene.add(group);

    scene.add(new THREE.HemisphereLight(0x826df6, 0x141416, 0.8));
    const key = new THREE.DirectionalLight(0xa899fa, 2.5);
    key.position.set(4, 5, 3);
    scene.add(key);

    tl = gsap.timeline();
    tl.from(camera.position, { z: 15, duration: 2.0, ease: 'power3.out' })
      .from(group.rotation, { y: -1.5, duration: 2.0, ease: 'power3.out' }, 0)
      .from('.card', { y: 28, autoAlpha: 0, stagger: 0.08, duration: 0.6, ease: 'power2.out' }, 0.25);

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
    window.removeEventListener('pointermove', onMove);
    if (scene) {
      disposeObject(scene);
      scene = camera = null;
    }
  },
};
