import * as THREE from 'three';
import { showAssetRetryBanner } from '../core/assets.js';
import { createJakobTable } from '../math/jakob.js';
import { onThemeChange } from '../core/theme.js';
import lutUrl from '../../data/spectrum/jakob_srgb.bin?url';
import { spectrumMarkup } from './spectrum/content.js';
import { createStillLife, heatColour } from './spectrum/scene3d.js';
import {
  SOURCE_NAMES, bandError, comparePatches, metamerPair, sceneColours, verifyBandConvergence, verifyBaseline, verifyChromaticity, verifyRoundTrip,
} from './spectrum/model.js';

/**
 * Pillar 01: RGB baseline versus spectral path on the 24 ColorChecker patches and the still-life 3D scene.
 * All numbers come from src/math through ./spectrum/model.js.
 */

// N = 40 is the smallest N in the lattice whose worst error against the 5 nm grid stays under 1 dE00 for every source (V3)
const DEFAULTS = Object.freeze({ source: 'Daylight', elevation: 40, bands: 40 });
let cleanup = [];

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rgb = (c) => `rgb(${c.map(Math.round).join(',')})`;
const f = (v, d = 2) => v.toFixed(d);

export default {
  id: 'spectrum',
  title: 'Spectrum',
  async mount({ root, sm, loadingManager }) {
    sm.clearView?.();
    root.innerHTML = spectrumMarkup({ defaults: DEFAULTS });
    const $ = (s) => root.querySelector(s);
    const stage = $('.sp-stage');
    const canvas = $('#sp-canvas');
    const ctx = canvas.getContext('2d');
    const spdCanvas = $('#sp-spd');
    const state = { ...DEFAULTS, adapted: true, integration: 'bands', meta: true, values: true, split: 0.5, table: null, view: 'patches', cmp: 'split', heat: false };

    const lut = await fetch(lutUrl).then((r) => r.arrayBuffer()).catch(() => null);
    if (lut) state.table = createJakobTable(lut);

    // Zero pop-in: the still life is awaited here, so the route is revealed with the final scene.
    let still = null;
    let alive = true;
    cleanup.push(() => { alive = false; });
    if (state.table && sm?.renderer) {
      try {
        still = await createStillLife({ root, renderer: sm.renderer, loadingManager, isAlive: () => alive });
        state.view = '3d';
      } catch (err) {
        console.warn('Spectrum still life failed to load', err);
        showAssetRetryBanner(root, 'still_life.glb', () => location.reload());
      }
    }
    if (!alive) { still?.dispose(); return; }
    const toneMapping = sm?.renderer?.toneMapping;

    // Verification that does not depend on the controls is computed once.
    const v0 = state.table ? verifyRoundTrip(state.table) : null;
    const v2 = verifyChromaticity();
    const v3 = verifyBandConvergence();
    $('#sp-verify').innerHTML = [
      ['V0 · sRGB → spectrum → XYZ (D65)', v0 ? `mean ${f(v0.mean, 3)} · max ${f(v0.max, 3)} ΔE00 ${v0.mean < 0.1 && v0.max < 0.5 ? '✓' : '✗'}` : 'LUT unavailable'],
      ['V1a · ColorChecker vs colour-science', 'checked in node --test'],
      ['V2 · xy of A, D50, D65, F2, F11', `max |Δ| ${v2.toFixed(5)} ${v2 < 5e-4 ? '✓' : '✗'}`],
      ['V3 · band convergence (max ΔE00 < 1)', `smallest N: ${v3.smallest ?? 'none'} ${v3.smallest ? '✓' : '✗'} · ${v3.table.map((r) => `${r.bands}: ${f(r.max)}`).join(' · ')}`],
      ['V1b · published sRGB values', 'not included'],
      ...verifyBaseline().map((r) => [`V4 · RGB baseline vs spectral · ${r.source}`, `mean ${f(r.mean)} · max ${f(r.max)} ΔE00 · worst: ${r.worst.join(', ')}`]),
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');

    const bands = () => (state.integration === 'bands' ? state.bands : null);
    let result = null;

    const is3d = () => Boolean(still) && state.view === '3d';
    /** Horizontal span of the screen that the HUD panel leaves free, read live so it follows the panel while it opens or closes. */
    function free() {
      const panel = root.querySelector('.panel.case');
      const hud = root.querySelector('.hud-shell');
      const wide = innerWidth > innerHeight && innerWidth > 900;
      const right = wide && panel && !hud?.classList.contains('is-collapsed') ? Math.min(innerWidth, panel.getBoundingClientRect().left) : innerWidth;
      return { left: 0, width: Math.max(1, right) };
    }
    const splitPx = () => { const a = free(); return a.left + state.split * a.width; };

    function layout() {
      const panel = root.querySelector('.panel.case');
      const wide = innerWidth > innerHeight && innerWidth > 900;
      const hud = root.querySelector('.hud-shell');
      const collapsed = hud?.classList.contains('is-collapsed');
      const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const right = wide && !collapsed && panel ? Math.max(0, innerWidth - panel.getBoundingClientRect().left) : 0;
      stage.style.setProperty('--sp-top', `${top}px`);
      stage.style.setProperty('--sp-right', is3d() ? '0px' : `${right}px`);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const { width, height } = stage.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function draw() {
      if (!result || state.view !== 'patches') return;
      const { width: W, height: H } = stage.getBoundingClientRect();
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = css('--bg-surface-elevated') || '#eee';
      ctx.fillRect(0, 0, W, H);
      const pad = 24;
      const metaH = state.meta ? Math.min(150, H * 0.26) : 0;
      const cell = Math.max(20, Math.min((W - 2 * pad) / 6, (H - 2 * pad - metaH - 36) / 4));
      const gw = cell * 6;
      const x0 = (W - gw) / 2;
      const y0 = Math.max(pad + 24, (H - metaH - cell * 4) / 2 - 8);
      const splitX = W * state.split;
      const label = (c, text, x, y, size = 10) => {
        ctx.font = `600 ${size}px JetBrains Mono, monospace`;
        ctx.fillStyle = c[1] * 0.7152 + c[0] * 0.2126 + c[2] * 0.0722 > 140 ? '#111' : '#fff';
        ctx.fillText(text, x, y);
      };
      const paint = (pick) => {
        result.patches.forEach((p, i) => {
          const x = x0 + (i % 6) * cell;
          const y = y0 + Math.floor(i / 6) * cell;
          ctx.fillStyle = rgb(pick(p));
          ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
          ctx.strokeStyle = 'rgba(0,0,0,0.18)';
          ctx.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5);
          if (state.values && cell > 44) label(pick(p), f(p.de, 1), x + 8, y + cell - 9);
        });
      };
      paint((p) => p.spectral);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, H);
      ctx.clip();
      ctx.fillStyle = css('--bg-surface-elevated') || '#eee';
      ctx.fillRect(0, 0, W, H);
      paint((p) => p.baseline);
      ctx.restore();

      if (state.meta) {
        const pair = metamerPair({ source: state.source, elevation: state.elevation, bands: bands(), adapted: state.adapted, table: state.table });
        const my = y0 + cell * 4 + 22;
        const sw = Math.min(cell * 1.3, (W - 2 * pad) / 3);
        const sh = Math.max(24, Math.min(metaH - 44, cell));
        const text = css('--text-primary') || '#111';
        ctx.fillStyle = text;
        ctx.font = '600 10px JetBrains Mono, monospace';
        ctx.fillText('METAMER PAIR · measured blue vs upsampled cloth', x0, my - 6);
        if (pair) {
          ctx.fillStyle = rgb(pair.current.measured);
          ctx.fillRect(x0, my, sw, sh);
          ctx.fillStyle = rgb(pair.current.upsampled);
          ctx.fillRect(x0 + sw + 8, my, sw, sh);
          ctx.fillStyle = text;
          ctx.font = '500 11px JetBrains Mono, monospace';
          ctx.fillText(`ΔE00 ${f(pair.current.de, 1)} under ${state.source}`, x0 + 2 * sw + 24, my + sh / 2 - 4);
          ctx.fillText(`ΔE00 ${f(pair.d65.de, 1)} under D65`, x0 + 2 * sw + 24, my + sh / 2 + 12);
        }
      }
    }

    const asSide = (c, kind) => ({
      materials: Object.fromEntries(Object.entries(c.materials).map(([k, v]) => [k, kind === 'heat' ? heatColour(v.de) : v[kind]])),
      patches: c.patches.map((v) => (kind === 'heat' ? heatColour(v.de) : v[kind])),
    });
    const sceneAt = (source) => sceneColours({ source, elevation: state.elevation, bands: bands(), adapted: state.adapted, table: state.table, albedos: still.albedos });

    /** Each half of the 3D view gets its own colour set: RGB baseline vs spectral, or D65 vs the chosen source (both spectral). */
    let lastScene = null;
    function updateScene() {
      if (!still) return;
      const cur = sceneAt(state.source);
      lastScene = cur;
      const light = state.cmp === 'light';
      const heat = state.heat && !light;
      still.setSides(light ? asSide(sceneAt('D65'), 'spectral') : asSide(cur, 'baseline'), asSide(cur, heat ? 'heat' : 'spectral'));
      $('#sp-tag-l').textContent = light ? 'D65 · SPECTRAL' : 'RGB BASELINE';
      $('#sp-tag-r').textContent = heat ? 'ΔE00 HEATMAP' : light ? `${state.source.toUpperCase()} · SPECTRAL` : 'SPECTRAL PATH';
      $('#sp-legend').hidden = !heat;
      still.setLabeler((i, side) => {
        const [name, material, kind] = i === 0 ? ['A', 'Mat_Cloth_Measured', 'measured'] : ['B', 'Mat_Cloth_Upsampled', 'upsampled'];
        if (light) return `${name} · ${kind}`;
        if (side === 'left') return `${name} · RGB colour`;
        return heat ? `${name} · ΔE00 ${f(lastScene.materials[material].de, 1)}` : `${name} · ${kind}`;
      });
    }

    function refresh() {
      result = comparePatches({ source: state.source, elevation: state.elevation, bands: bands(), adapted: state.adapted });
      const band = bandError({ source: state.source, elevation: state.elevation, bands: state.bands });
      const sun = state.source === 'Daylight';
      $('#sp-sun').classList.toggle('sp-dim', !sun);
      $('#sp-bands-row').classList.toggle('sp-dim', state.integration !== 'bands');
      $('#sp-elev-o').textContent = `${state.elevation}°`;
      $('#sp-live').innerHTML = [
        ['Chromaticity x, y', `${f(result.xy[0], 4)}, ${f(result.xy[1], 4)}`],
        ['CCT (McCamy)', `${Math.round(result.cct)} K`],
        ['RGB baseline vs spectral, mean / max ΔE00', `${f(result.mean)} / ${f(result.max)}`],
        ['Worst patch', `${result.worst.name} (${f(result.worst.de, 1)})`],
        [`Band error vs 5 nm (N = ${state.bands}), mean / max ΔE00`, `${f(band.mean)} / ${f(band.max)}`],
      ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
      drawSpd();
      updateScene();
      draw();
    }

    function drawSpd() {
      const g = spdCanvas.getContext('2d');
      const { width: w, height: h } = spdCanvas;
      g.clearRect(0, 0, w, h);
      const peak = Math.max(...result.spd);
      if (state.integration === 'bands') {
        g.fillStyle = css('--accent-glow-strong') || 'rgba(99,70,232,.18)';
        for (let b = 0; b < state.bands; b += 2) g.fillRect((b * w) / state.bands, 0, w / state.bands, h);
      }
      g.strokeStyle = css('--accent-primary') || '#6346E8';
      g.lineWidth = 2;
      g.beginPath();
      result.spd.forEach((v, i) => {
        const x = (i / (result.spd.length - 1)) * w;
        const y = h - 6 - (v / peak) * (h - 14);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      g.stroke();
    }

    const setOn = (group, btn) => group.querySelectorAll('button').forEach((b) => { const v = b === btn; b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); });
    const tagL = $('#sp-tag-l');
    const tagR = $('#sp-tag-r');
    let frame = 0;
    /** In the 3D view the bar, both tags and the cloth labels are placed every frame from the free area, so a HUD that opens or closes never leaves them behind. */
    function place() {
      if (is3d()) {
        const a = free();
        const x = a.left + state.split * a.width;
        bar.style.left = `${x}px`;
        const room = (w) => Math.max(0, w - 24);
        Object.assign(tagL.style, { left: `${x - 10}px`, right: 'auto', transform: 'translateX(-100%)', maxWidth: `${room(x - a.left)}px` });
        Object.assign(tagR.style, { left: `${x + 10}px`, right: 'auto', transform: 'none', maxWidth: `${room(a.left + a.width - x)}px` });
      } else {
        bar.style.left = `${state.split * 100}%`;
        for (const t of [tagL, tagR]) Object.assign(t.style, { left: '', right: '', transform: '', maxWidth: '' });
      }
      frame = requestAnimationFrame(place);
    }

    const toggle = (btn, key) => { state[key] = !state[key]; btn.classList.toggle('on', state[key]); btn.setAttribute('aria-pressed', String(state[key])); };

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled || !root.contains(b)) return;
      if (b.closest('#sp-src')) { state.source = b.dataset.s; setOn(b.parentElement, b); }
      else if (b.closest('#sp-presets')) { state.elevation = +b.dataset.e; $('#sp-elev').value = state.elevation; setOn(b.parentElement, b); }
      else if (b.closest('#sp-mode')) { state.adapted = b.dataset.adapted === '1'; setOn(b.parentElement, b); }
      else if (b.closest('#sp-integ')) { state.integration = b.dataset.i; setOn(b.parentElement, b); }
      else if (b.closest('#sp-bands')) { state.bands = +b.dataset.n; setOn(b.parentElement, b); }
      else if (b.closest('#sp-view')) { state.view = b.dataset.v; setOn(b.parentElement, b); applyView(); }
      else if (b.closest('#sp-cmp')) { state.cmp = b.dataset.c; setOn(b.parentElement, b); }
      else if (b.id === 'sp-heat') toggle(b, 'heat');
      else if (b.id === 'sp-meta') toggle(b, 'meta');
      else if (b.id === 'sp-values') toggle(b, 'values');
      else return;
      refresh();
    };
    const view = still && {
      scene: still.scene,
      camera: still.camera,
      update: () => still.update(splitPx()),
      resize: (w, h) => still.resize(w, h),
      render: (r) => still.render(r, splitPx()),
    };
    const applyView = () => {
      const three = Boolean(still) && state.view === '3d';
      stage.dataset.view = three ? '3d' : 'patches';
      $('#sp-cmp-row').classList.toggle('sp-dim', !three);
      $('#sp-heat').classList.toggle('sp-dim', !three);
      if (sm?.renderer) { if (three) sm.setView(view); else sm.clearView(); }
      layout();
    };
    if (!still) $('#sp-view').closest('.hud-cta-row').hidden = true;
    root.addEventListener('click', onClick);
    $('#sp-elev').addEventListener('input', (e) => {
      state.elevation = +e.target.value;
      $('#sp-presets').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.e === state.elevation));
      refresh();
    });

    // [ and ] step through the light sources
    const onKey = (e) => {
      const d = e.key === ']' ? 1 : e.key === '[' ? -1 : 0;
      if (!d || e.target.closest?.('input')) return;
      const i = (SOURCE_NAMES.indexOf(state.source) + d + SOURCE_NAMES.length) % SOURCE_NAMES.length;
      $('#sp-src').querySelectorAll('button')[i].click();
    };
    addEventListener('keydown', onKey);

    // split bar
    const bar = $('#sp-bar');
    const setSplit = (p) => {
      state.split = Math.min(0.85, Math.max(0.15, p)); // keeps both tags and labels readable on either side
      if (!is3d()) bar.style.left = `${state.split * 100}%`;
      bar.setAttribute('aria-valuenow', String(Math.round(state.split * 100)));
      draw();
    };
    let dragging = false;
    bar.addEventListener('pointerdown', (e) => { dragging = true; bar.setPointerCapture(e.pointerId); });
    const onMove = (e) => {
      if (!dragging) return;
      const a = is3d() ? free() : stage.getBoundingClientRect();
      setSplit((e.clientX - a.left) / a.width);
    };
    const onUp = () => { dragging = false; };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    bar.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') setSplit(state.split - 0.03);
      if (e.key === 'ArrowRight') setSplit(state.split + 0.03);
    });

    addEventListener('resize', layout);
    const offTheme = onThemeChange(() => { drawSpd(); draw(); });
    cleanup.push(() => {
      removeEventListener('resize', layout);
      removeEventListener('keydown', onKey);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      root.removeEventListener('click', onClick);
      offTheme();
      cancelAnimationFrame(frame);
      sm?.clearView?.();
      still?.dispose();
      if (toneMapping !== undefined) sm.renderer.toneMapping = toneMapping;
    });

    $('#sp-presets').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.e === state.elevation));
    if (still) sm.renderer.toneMapping = THREE.AgXToneMapping; // the tone curve of the Blender render
    refresh();
    applyView();
    place();
  },
  unmount() {
    cleanup.forEach((fn) => fn());
    cleanup = [];
  },
};
