import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';

let scene, camera, tl, onMove;

const PROJECTS = [
  { href: '/projects/lightspace', no: '01', alloc: 60, pillar: 'Light', title: 'Hybrid Architectural Lighting', text: 'Baked uv1 GI + runtime sun, relative illuminance heatmap, 1/d² · cos θ validation.' },
  { href: '/projects/spatial-imaging', no: '02', alloc: 25, pillar: 'Imaging', title: 'Drone Spatial Scanning & Reconstruction', text: 'FloatType depth pass, OpenGL back-projection, calibration-plane RMSE and ΔX/ΔY.' },
  { href: '/projects/robotic-arm', no: '03', alloc: 15, pillar: 'XR / Interaction', title: 'Articulated Robotic Arm', text: 'Homogeneous FK chain verified against matrixWorld, clipping inspection, picking HUD.' },
];

export default {
  id: 'home',
  title: 'Interactive 3D · Light · Imaging',
  mount({ root, sm }) {
    root.innerHTML = `
      <section class="hero">
        <p class="kicker">Interactive 3D · Real-time Graphics · Computational Imaging · Spatial Lighting</p>
        <h1>From spatial design and CGI<br/>to computational light &amp; imaging.</h1>
        <p class="lead">Three technical case studies built with Three.js, GLSL and linear-space evaluation — each documented
        from problem to measured evaluation and stated limitations.</p>
      </section>
      <section class="pillars">
        ${PROJECTS.map((p) => `
          <a class="card" href="${p.href}" data-link>
            <span class="alloc">${p.no} · ${p.pillar} · ${p.alloc}%</span>
            <h3>${p.title}</h3>
            <p>${p.text}</p>
            <div class="bar"><i style="width:${p.alloc}%"></i></div>
          </a>`).join('')}
      </section>`;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07080c);
    scene.fog = new THREE.FogExp2(0x07080c, 0.06);
    camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
    camera.position.set(0, 0, 9);

    // Point field (nod to Project 02) around a lit wireframe form (Project 01) on an articulated ring (Project 03)
    const N = 4000;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = 3.2 + Math.random() * 2.5, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.6, r * Math.sin(ph) * Math.sin(th)], i * 3);
      c.setHSL(0.08 + Math.random() * 0.5, 0.8, 0.6);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.025, vertexColors: true, transparent: true, opacity: 0.85 }));
    points.name = 'field';

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6, 1),
      new THREE.MeshStandardMaterial({ color: 0xd8c3a5, roughness: 0.35, metalness: 0.1, flatShading: true }),
    );
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(core.geometry), new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.25 }));
    wire.scale.setScalar(1.08);
    const group = new THREE.Group();
    group.add(points, core, wire);
    group.position.x = 2.4;
    scene.add(group);

    scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x1a120a, 0.6));
    const key = new THREE.DirectionalLight(0xffd2a0, 2.5);
    key.position.set(4, 5, 3);
    scene.add(key);

    tl = gsap.timeline();
    tl.from(camera.position, { z: 16, duration: 2.2, ease: 'power3.out' })
      .from(group.rotation, { y: -1.5, duration: 2.2, ease: 'power3.out' }, 0)
      .from('.card', { y: 30, autoAlpha: 0, stagger: 0.12, duration: 0.7, ease: 'power2.out' }, 0.3);

    const mouse = { x: 0, y: 0 };
    onMove = (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; };
    addEventListener('pointermove', onMove);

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
    removeEventListener('pointermove', onMove);
    disposeObject(scene);
    scene = camera = null;
  },
};
