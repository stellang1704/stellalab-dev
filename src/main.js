import './core/telemetry.js'; // must load first to capture console/WebGL errors
import './styles.css';
import { SceneManager } from './core/SceneManager.js';
import { Router } from './core/Router.js';

const sm = new SceneManager(document.getElementById('gl'));

const router = new Router({
  root: document.getElementById('app'),
  sm,
  routes: {
    '/': () => import('./routes/HomeRoute.js'),
    '/lightspace': () => import('./routes/LightspaceRoute.js'),
    '/spatial-imaging': () => import('./routes/SpatialImagingRoute.js'),
    '/robotic-arm': () => import('./routes/RoboticArmRoute.js'),
    '/cgi': () => import('./routes/CgiRoute.js'),
    '/cgi/:slug': () => import('./routes/CgiDetailRoute.js'),
    '/about': () => import('./routes/AboutRoute.js'),
  },
  notFound: () => import('./routes/NotFoundRoute.js'),
});

router.start();
