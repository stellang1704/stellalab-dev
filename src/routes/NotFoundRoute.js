import * as THREE from 'three';
import { gsap } from 'gsap';
import { disposeObject } from '../core/SceneManager.js';

let scene;

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export default {
  id: 'not-found',
  title: '404 · Route Not Found',
  mount({ root, sm }) {
    const safePath = escapeHtml(typeof location !== 'undefined' ? location.pathname : '/unknown');
    root.innerHTML = `
      <div class="about-grid-bg" aria-hidden="true"></div>
      <section class="not-found-wrap">
        <div class="panel not-found-panel">
          <p class="kicker">ERR // 404 &middot; Signal Lost</p>
          <div class="not-found-code" aria-hidden="true">404</div>
          <h1>Route not found in spatial index</h1>
          <p class="subtitle">
            The requested path <code class="not-found-path">${safePath}</code> is not mapped in this lab build.
            Return to the main overview or jump directly to an active module below.
          </p>
          <div class="not-found-actions">
            <a class="btn on" href="/" data-link>&larr; Back to Home</a>
          </div>
          <div class="not-found-links">
            <span class="mono not-found-label">ACTIVE MODULES //</span>
            <a href="/lightspace" data-link><span>01</span> Lightspace</a>
            <a href="/spatial-imaging" data-link><span>02</span> Spatial Imaging</a>
            <a href="/robotic-arm" data-link><span>03</span> Robotic Arm</a>
            <a href="/cgi" data-link><span>04</span> CGI &amp; Comp</a>
            <a href="/about" data-link><span>05</span> About</a>
          </div>
        </div>
      </section>`;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
    camera.position.set(0, 0, 8);

    gsap.from('.not-found-panel', { y: 18, autoAlpha: 0, duration: 0.45, ease: 'power2.out', clearProps: 'transform' });

    sm.setView({ scene, camera });
  },
  unmount() {
    if (scene) {
      disposeObject(scene);
      scene = null;
    }
  },
};
