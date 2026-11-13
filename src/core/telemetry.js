/**
 * In-browser telemetry consumed by the verify-3d-math skill (Stage 2).
 * Captures console errors, WebGL/shader warnings, FPS and per-route measured metrics.
 */
const globalScope = typeof window !== 'undefined' ? window : globalThis;
const T = (globalScope.__STELLALAB_TELEMETRY__ = globalScope.__STELLALAB_TELEMETRY__ || {
  consoleErrors: [],
  webglWarnings: [],
  webgl: { version: null, renderer: null },
  fps: null,
  frameTimeMs: null,
  route: null,
  routes: {},
});

const WEBGL_RE = /(WebGL|GL_|THREE\.WebGLProgram|shader|GL ERROR|INVALID_)/i;
const stringify = (args) =>
  args.map((a) => (a instanceof Error ? `${a.message}` : typeof a === 'object' ? safeJSON(a) : String(a))).join(' ');
function safeJSON(o) {
  try { return JSON.stringify(o); } catch { return String(o); }
}

const origError = console.error.bind(console);
const origWarn = console.warn.bind(console);
console.error = (...args) => {
  const msg = stringify(args);
  T.consoleErrors.push(msg);
  if (WEBGL_RE.test(msg)) T.webglWarnings.push(msg);
  origError(...args);
};
console.warn = (...args) => {
  const msg = stringify(args);
  if (WEBGL_RE.test(msg)) T.webglWarnings.push(msg);
  origWarn(...args);
};
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => T.consoleErrors.push(`${e.message} @ ${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => T.consoleErrors.push(`Unhandled rejection: ${e.reason?.message ?? e.reason}`));
}

export function setWebGLInfo(renderer) {
  const gl = renderer.getContext();
  T.webgl.version = renderer.capabilities.isWebGL2 !== false && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 2 : 1;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  T.webgl.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  T.webgl.floatColorBuffer = !!gl.getExtension('EXT_color_buffer_float');
}

export function setRouteMetrics(name, metrics) {
  T.routes[name] = { ...(T.routes[name] ?? {}), ...metrics, updatedAt: new Date().toISOString() };
}

export function setFps(fps, frameTimeMs) {
  T.fps = Math.round(fps * 10) / 10;
  T.frameTimeMs = Math.round(frameTimeMs * 100) / 100;
}

export function setCurrentRoute(name) {
  T.route = name;
}

export default T;
