import { CGI_PROJECTS, getCgiProjectBySlug } from '../data/cgiProjects.js';

/**
 * Canonical Route Manifest module.
 * Single source of truth for route metadata, document titles, loading nav labels,
 * HUD route classification, and dynamic parameter validation.
 */

export const ROUTE_MANIFEST = Object.freeze([
  Object.freeze({ path: '/', id: 'home', title: 'stellalab.dev', navLabel: 'HOME', isHud: false }),
  Object.freeze({ path: '/lightspace', id: 'lightspace', title: 'Lightspace', navLabel: 'LIGHTSPACE', isHud: true }),
  Object.freeze({ path: '/spatial-imaging', id: 'spatial-imaging', title: 'Spatial Imaging', navLabel: 'SPATIAL IMAGING', isHud: true }),
  Object.freeze({ path: '/robotic-arm', id: 'robotic-arm', title: 'Robotic Arm', navLabel: 'ROBOTIC ARM', isHud: true }),
  Object.freeze({ path: '/cgi', id: 'cgi', title: 'CGI', navLabel: 'CGI', isHud: false }),
  Object.freeze({ path: '/about', id: 'about', title: 'About', navLabel: 'ABOUT', isHud: false }),
]);

const BY_PATH = new Map(ROUTE_MANIFEST.map((r) => [r.path, r]));
const HUD_IDS = new Set(ROUTE_MANIFEST.filter((r) => r.isHud).map((r) => r.id));

export function formatDocumentTitle(pageTitle) {
  return !pageTitle || pageTitle === 'stellalab.dev' ? 'stellalab.dev' : `${pageTitle} | stellalab.dev`;
}

export function isHudRouteId(id) {
  return HUD_IDS.has(id);
}

export function isValidRouteParams(params) {
  if (params?.slug && !getCgiProjectBySlug(params.slug)) return false;
  return true;
}

export function resolveNavLabel(path) {
  const exact = BY_PATH.get(path);
  if (exact) return exact.navLabel;
  if (path.startsWith('/cgi/')) {
    return getCgiProjectBySlug(path.slice(5))?.title.toUpperCase() ?? BY_PATH.get('/cgi').navLabel;
  }
  return path;
}

export const BOOT_ROUTE_TITLES = Object.freeze(
  Object.fromEntries(ROUTE_MANIFEST.map((r) => [r.path, formatDocumentTitle(r.title)])),
);

export const BOOT_CGI_SLUGS = Object.freeze(CGI_PROJECTS.map((p) => p.slug));
