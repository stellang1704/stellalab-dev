import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';

let scene;

export default {
  id: 'about',
  title: 'About',
  mount({ root, sm }) {
    root.innerHTML = `
      <section class="about">
        <div class="panel">
          <p class="kicker">About</p>
          <h1>Spatial design → CGI → computational graphics &amp; imaging</h1>
          <p class="subtitle">Interior Architecture background, 4+ years of professional CGI production, now building
          technically grounded real-time graphics, imaging and XR systems.</p>
          <p class="timeline">Interior Architecture → Professional CGI → Real-time 3D → Computational Graphics &amp; Imaging → Extended Reality</p>
        </div>
        <div class="panel">
          <h2>Academic background</h2>
          <ul>
            <li>BSc Interior Architecture — Yonsei University (spatial composition, architectural environments, lighting, visual communication).</li>
          </ul>
          <h2>Professional experience</h2>
          <ul><li>CGI Artist / Generalist — 3D modelling, materials, lighting, rendering and visual production (4+ years).</li></ul>
          <h2>Computer science &amp; mathematics</h2>
          <ul>
            <li>HarvardX CS50x — Introduction to Computer Science.</li>
            <li>Coursera — Linear Algebra, Calculus, Probability.</li>
            <li>Architectural lighting physics — inverse-square law, Lambert's cosine law, radiative transfer fundamentals.</li>
          </ul>
          <h2>Engineering &amp; Research Focus</h2>
          <p>Core focus: <em>real-time spatial illumination, radiometric simulation, and depth-guided environment reconstruction for
          spatial computing and interactive 3D</em>. All case studies are engineered as independent technical prototypes with reproducible numerical verification.</p>
          <p class="muted mono">Contact: <a href="mailto:stella.ng1704@gmail.com?subject=Inquiry%20%E2%80%94%20STELLALAB.DEV">stella.ng1704@gmail.com</a> · GitHub: <a href="https://github.com/stellang1704" target="_blank" rel="noopener">stellang1704</a> · <a href="/cv-placeholder.html" target="_blank" rel="noopener">CV &nearr;</a></p>
        </div>
      </section>`;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);
    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 50);
    camera.position.set(0, 0, 10);
    const grid = new THREE.GridHelper(40, 40, 0x826df6, 0x22222a);
    grid.rotation.x = Math.PI / 2.4;
    grid.position.set(4, -3, -6);
    scene.add(grid);
    gsap.from('.about .panel', { y: 24, autoAlpha: 0, stagger: 0.15, duration: 0.6, ease: 'power2.out' });
    sm.setView({ scene, camera, update: (dt) => { grid.rotation.z += dt * 0.02; } });
  },
  unmount() {
    disposeObject(scene);
    scene = null;
  },
};
