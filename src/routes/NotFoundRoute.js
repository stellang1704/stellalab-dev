import * as THREE from 'three';
import { disposeObject } from '../core/SceneManager.js';
import { escapeHtml, renderNotFoundMarkup } from '../core/notFoundView.js';

let scene;

export default {
  id: 'not-found',
  title: '404',
  mount({ root, sm }) {
    const safePath = escapeHtml(typeof location !== 'undefined' ? location.pathname : '/unknown');
    root.innerHTML = renderNotFoundMarkup({
      kicker: 'ERR // 404 &middot; Signal Lost',
      title: 'Route not found in spatial index',
      description: `The requested path <code class="not-found-path">${safePath}</code> is not mapped in this lab build. Return to the main overview or jump directly to an active module below.`,
      actionsHtml: '<a class="btn on" href="/" data-link>&larr; Back to Home</a>',
    });

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141416);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 50);
    camera.position.set(0, 0, 8);

    sm.setView({ scene, camera });
  },
  unmount() {
    if (scene) {
      disposeObject(scene);
      scene = null;
    }
  },
};
