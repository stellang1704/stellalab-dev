import * as THREE from 'three';
import { showAssetRetryBanner } from '../core/assets.js';
import { createJakobTable } from '../math/jakob.js';
import { onThemeChange } from '../core/theme.js';
import v1a from '../../data/spectrum/v1a.json';
import lutUrl from '../../data/spectrum/jakob_srgb.bin?url';
import { REFERENCES, spectrumMarkup } from './spectrum/content.js';
import { spectrumPaper } from './spectrum/paper.js';
import { createStillLife, heatColour } from './spectrum/scene3d.js';
import {
  BASELINE_NOTE, D65_NOTE, cctControl, metamerLabel, v1aRow, DE_DOMAIN, SOURCE_NAMES, bandError, comparePatches, deContext, metamerPair, sceneColours, verifyBandConvergence, verifyBaseline, verifyChromaticity, verifyRoundTrip,
} from './spectrum/model.js';

/**
 * Pillar 01: RGB baseline versus spectral path on the 24 ColorChecker patches and the still-life 3D scene.
 * All numbers come from src/math through ./spectrum/model.js.
 */

// N = 40 is the smallest N in the lattice whose worst error against the 5 nm grid stays under 1 dE00 for every source (V3)
// Unadapted F2 by default: Daylight is almost D65, where RGB and spectral agree only because the RGB baseline is not clipped (largest dE00 about 1); F2 is where they differ most
// and Adapted white-balances every light to D65, which hides most of what a light source does to the room
const HEAT_TIP = 'Still life view: paint the spectral side with the color error of each material';
const DEFAULTS = Object.freeze({ source: 'F2', cct: 5503, bands: 40, adapted: false });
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
    const state = { ...DEFAULTS, integration: 'bands', values: true, split: 0.5, table: null, view: 'patches', cmp: 'split', heat: false };

    const lut = await fetch(lutUrl).then((r) => r.arrayBuffer()).catch(() => null);
    if (lut) state.table = createJakobTable(lut);
    // The PDF report has its own text and figures; core/report.js picks it up from the shell.
    $('.hud-shell').reportPaper = () => spectrumPaper({ lut: state.table, v1a, references: REFERENCES, commit: __COMMIT__ });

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
      ['V0 · sRGB → spectrum → XYZ (D65)', v0 ? `mean ${f(v0.mean, 3)} · max ${f(v0.max, 3)} ΔE00` : 'LUT unavailable', v0 && (v0.mean < 0.1 && v0.max < 0.5 ? 'pass' : 'fail')],
      ['V1a · ColorChecker vs colour-science', v1aRow(v1a).text, v1aRow(v1a).pass ? 'pass' : 'fail'],
      ['V2 · xy of A, D50, D65, F2, F11', `max |Δ| ${v2.toFixed(5)}`, v2 < 5e-4 ? 'pass' : 'fail'],
      ['V3 · band convergence (max ΔE00 < 1)', `smallest N: ${v3.smallest ?? 'none'} · ${v3.table.map((r) => `${r.bands}: ${f(r.max)}`).join(' · ')}`, v3.smallest ? 'pass' : 'fail'],
      ...verifyBaseline().map((r) => [`V4 · RGB baseline vs spectral · ${r.source}`, `mean ${f(r.mean)} · max ${f(r.max)} ΔE00 · ${r.source === 'D65' ? D65_NOTE : `worst: ${r.worst.join(', ')}`}`]),
    ].map(([k, v, cls]) => `<tr><td>${k}</td><td${cls ? ` class="${cls}"` : ''}>${v}</td></tr>`).join('') + `<tr><td colspan="2">${BASELINE_NOTE} ${DE_DOMAIN}</td></tr>`;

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

    let usableH = 0;
    function layout() {
      const panel = root.querySelector('.panel.case');
      const wide = innerWidth > innerHeight && innerWidth > 900;
      const hud = root.querySelector('.hud-shell');
      const collapsed = hud?.classList.contains('is-collapsed');
      const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
      const right = wide && !collapsed && panel ? Math.min(Math.round(innerWidth * 0.55), panel.offsetWidth + 24) : 0;
      stage.style.setProperty('--sp-top', `${top}px`);
      stage.style.setProperty('--sp-right', is3d() ? '0px' : `${right}px`);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const { width, height } = stage.getBoundingClientRect();
      if (!wide && innerWidth <= 900) {
        usableH = !collapsed && panel
          ? Math.max(180, panel.getBoundingClientRect().top - top)
          : Math.max(180, height - 52);
      } else {
        usableH = height;
      }
      stage.style.setProperty('--sp-usable-h', `${Math.round(usableH)}px`);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    const patchTip = $('#sp-patch-tip');
    let gridRect = null;
    let activePatch = -1;
    let pinnedPatch = false;

    const deTier = (de) => (de < 1 ? 'Imperceptible' : de < 2 ? 'Subtle' : de < 5 ? 'Visible' : 'Strong shift');
    const titleCap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

    function hidePatchTip() {
      activePatch = -1;
      pinnedPatch = false;
      if (patchTip) patchTip.hidden = true;
    }

    function showPatchTip(idx) {
      if (!patchTip || !result || !gridRect || state.view !== 'patches' || idx < 0 || idx >= result.patches.length) {
        hidePatchTip();
        return;
      }
      activePatch = idx;
      const p = result.patches[idx];
      const baseRgb = rgb(p.baseline);
      const specRgb = rgb(p.spectral);
      const baseInk = p.baseline[1] * 0.7152 + p.baseline[0] * 0.2126 + p.baseline[2] * 0.0722 > 140 ? '#111' : '#fff';
      const specInk = p.spectral[1] * 0.7152 + p.spectral[0] * 0.2126 + p.spectral[2] * 0.0722 > 140 ? '#111' : '#fff';
      patchTip.innerHTML = `
        <div class="sp-pt-head"><span>#${String(idx + 1).padStart(2, '0')} &middot; ${titleCap(p.name)}</span></div>
        <div class="sp-pt-swatches">
          <span style="background:${baseRgb};color:${baseInk}">RGB</span>
          <span style="background:${specRgb};color:${specInk}">SPECTRAL</span>
        </div>
        <div class="sp-pt-meta">&Delta;E00 <b>${f(p.de, 2)}</b> &middot; ${deTier(p.de)}</div>`;
      patchTip.hidden = false;

      const { width: W, height: H } = stage.getBoundingClientRect();
      const col = idx % 6;
      const row = Math.floor(idx / 6);
      const cx = gridRect.x0 + (col + 0.5) * gridRect.cell;
      const py = gridRect.y0 + row * gridRect.cell;
      const tw = patchTip.offsetWidth || 196;
      const th = patchTip.offsetHeight || 84;
      const left = Math.max(8, Math.min(W - tw - 8, cx - tw * 0.5));
      const above = py - th - 10;
      const top = above >= 46 ? above : Math.min((usableH || H) - th - 8, py + gridRect.cell + 10);
      patchTip.style.left = `${Math.round(left)}px`;
      patchTip.style.top = `${Math.round(Math.max(46, top))}px`;
    }

    function hitPatch(clientX, clientY) {
      if (!gridRect || state.view !== 'patches') return -1;
      const sr = stage.getBoundingClientRect();
      const mx = clientX - sr.left;
      const my = clientY - sr.top;
      const col = Math.floor((mx - gridRect.x0) / gridRect.cell);
      const row = Math.floor((my - gridRect.y0) / gridRect.cell);
      return col >= 0 && col < 6 && row >= 0 && row < 4 ? row * 6 + col : -1;
    }

    function draw() {
      if (!result || state.view !== 'patches') return;
      const { width: W, height: H } = stage.getBoundingClientRect();
      const freeH = usableH || H;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = css('--bg-surface-elevated') || '#eee';
      ctx.fillRect(0, 0, W, H);
      const pad = W < 520 ? 16 : 24;
      const topClear = pad + 28;
      const captionH = 26;
      const cell = Math.max(20, Math.min((W - 2 * pad) / 6, (freeH - topClear - pad - captionH) / 4));
      const gw = cell * 6;
      const gh = cell * 4;
      const x0 = (W - gw) / 2;
      const y0 = Math.max(topClear, (freeH - gh - captionH + topClear - pad) / 2);
      gridRect = { x0, y0, cell, gw, gh };
      const splitX = W * state.split;
      const fontSize = cell < 48 ? 9 : 10;
      const label = (c, text, x, y) => {
        ctx.font = `600 ${fontSize}px JetBrains Mono, monospace`;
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
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5);
          if (state.values && cell > 36) label(pick(p), f(p.de, 1), x + 7, y + cell - 8);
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

      // Concise 1-line chart legend directly under the 6x4 grid
      const capText = W < 460
        ? 'ColorChecker 24 · ΔE00 (RGB vs spectral) · Tap a patch'
        : 'Macbeth ColorChecker 24 · Numbers show ΔE00 (RGB vs spectral) · Hover a patch to inspect';
      ctx.fillStyle = css('--text-muted') || '#666';
      ctx.font = `500 ${W < 460 ? 9.5 : 10.5}px JetBrains Mono, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(capText, W / 2, y0 + gh + 19);
      ctx.textAlign = 'left';

      if (activePatch >= 0) showPatchTip(activePatch);
    }

    const asSide = (c, kind) => ({
      materials: Object.fromEntries(Object.entries(c.materials).map(([k, v]) => [k, kind === 'heat' ? heatColour(v.de) : v[kind]])),
      patches: c.patches.map((v) => (kind === 'heat' ? heatColour(v.de) : v[kind])),
    });
    const sceneAt = (source) => sceneColours({ source, cct: state.cct, bands: bands(), adapted: state.adapted, table: state.table, albedos: still.albedos });

    /** Each half of the 3D view gets its own colour set: RGB baseline vs spectral, or D65 vs the chosen source (both spectral). */
    let lastScene = null;
    function updateScene() {
      if (!still) return;
      const cur = sceneAt(state.source);
      lastScene = cur;
      const light = state.cmp === 'light';
      const heat = state.heat && !light;
      const left = light ? asSide(sceneAt('D65'), 'spectral') : asSide(cur, 'baseline');
      const right = asSide(cur, heat ? 'heat' : 'spectral');
      still.setSides(left, right);
      $('#sp-tag-l').textContent = light ? 'D65 · SPECTRAL' : 'RGB BASELINE';
      $('#sp-tag-r').textContent = heat ? 'ΔE00 HEATMAP' : light ? `${state.source.toUpperCase()} · SPECTRAL` : 'SPECTRAL PATH';
      $('#sp-legend').hidden = !heat;
      const sceneCtx = deContext({ scope: 'scene', adapted: state.adapted, bands: bands() });
      const worst = Object.entries(cur.materials).reduce((a, b) => (b[1].de > a[1].de ? b : a));
      const nice = { Mat_Cloth_Upsampled: 'cloth B', Mat_Cloth_Measured: 'cloth A' }[worst[0]] ?? worst[0].replace(/^Mat_/, '').replace(/[_.]/g, ' ');
      $('#sp-diff').textContent = light
        ? `Both halves are spectral: the right half is lit by ${state.source}, the left by D65.`
        : worst[1].de < 2
          ? `Under ${state.source} the RGB baseline is almost exact here (largest error ΔE00 ${f(worst[1].de, 1)} (${sceneCtx}), ${nice}). Try A or LED-RGB1${state.adapted ? ', or Unadapted,' : ''} to see where RGB fails.`
          : `Largest RGB-vs-spectral error in this scene: ${nice}, ΔE00 ${f(worst[1].de, 1)} (${sceneCtx}) under ${state.source}. Plain surfaces stay close; saturated ones drift.`;
      still.setLabeler((i, side) => {
        const [name, material, kind] = i === 0 ? ['A', 'Mat_Cloth_Measured', 'Measured'] : ['B', 'Mat_Cloth_Upsampled', 'Upsampled'];
        if (light) return `${name} · ${kind}`;
        if (side === 'left') return `${name} · RGB color`;
        return heat ? `${name} · ΔE00 ${f(lastScene.materials[material].de, 1)}` : `${name} · ${kind}`;
      });
    }

    function refresh() {
      result = comparePatches({ source: state.source, cct: state.cct, bands: bands(), adapted: state.adapted });
      const band = bandError({ source: state.source, cct: state.cct, bands: state.bands });
      const pair = metamerPair({ source: state.source, cct: state.cct, bands: bands(), adapted: state.adapted, table: state.table });
      // controls that change nothing in the current view are dimmed and disabled (no click, no keyboard focus)
      const gate = (el, off) => {
        el.classList.toggle('sp-dim', off);
        for (const b of el.matches('button') ? [el] : el.querySelectorAll('button')) b.disabled = off;
      };
      const three = is3d();
      gate($('#sp-cmp-row'), !three);
      gate($('#sp-heat'), !three || state.cmp === 'light');
      gate($('#sp-values'), three);
      gate($('#sp-bands-row'), state.integration !== 'bands');
      const cct = cctControl(state.source, state.cct, result.cct);
      $('#sp-cct').disabled = !cct.enabled;
      $('#sp-sun').classList.toggle('sp-dim', !cct.enabled);
      $('#sp-cct-o').textContent = cct.text;
      $('#sp-heat').dataset.tip = !three ? 'Available in the Still life view only' : state.cmp === 'light' ? 'Not available while comparing D65 | Source: both halves are spectral' : HEAT_TIP;
      $('#sp-live').innerHTML = [
        ['Chromaticity x, y', `${f(result.xy[0], 4)}, ${f(result.xy[1], 4)}`],
        ['Approx. CCT (McCamy 1992)', `${Math.round(result.cct)} K`],
        [`RGB baseline vs spectral, mean / max ΔE00 (${deContext({ scope: 'patches', adapted: state.adapted, bands: bands() })})`, `${f(result.mean)} / ${f(result.max)}`, state.adapted && !bands() ? null : 'Differs from V4 below only because V4 always uses Adapted and the 5 nm grid.'],
        ['Worst patch', `${titleCap(result.worst.name)} (${f(result.worst.de, 1)})`],
        ...(pair ? [[metamerLabel(state.source), `${f(pair.current.de)} · D65: ${f(pair.d65.de)}`]] : []),
        [`Band error vs 5 nm (N = ${state.bands}), mean / max ΔE00`, `${f(band.mean)} / ${f(band.max)}`],
      ].map(([k, v, tip]) => `<tr><td${tip ? ` title="${tip}"` : ''}>${k}</td><td>${v}</td></tr>`).join('');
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
    /** Moving the temperature controls selects Daylight, so they never look dead while another source is on. */
    const useDaylight = () => {
      if (state.source === 'Daylight') return;
      state.source = 'Daylight';
      setOn($('#sp-src'), $('#sp-src [data-s="Daylight"]'));
    };
    const tagL = $('#sp-tag-l');
    const tagR = $('#sp-tag-r');
    let frame = 0;
    /** In the 3D view the bar, both tags and the cloth labels are placed every frame from the free area, so a HUD that opens or closes never leaves them behind. */
    function place() {
      // both views: the bar and the two tags follow the split, so the right tag never sits under the HUD button in the corner
      const a = is3d() ? free() : stage.getBoundingClientRect();
      const x = a.left + state.split * a.width;
      bar.style.left = is3d() ? `${x}px` : `${state.split * 100}%`;
      const room = (w) => Math.max(0, w - 24);
      Object.assign(tagL.style, { left: `${x - a.left - 10}px`, right: 'auto', transform: 'translateX(-100%)', maxWidth: `${room(x - a.left)}px` });
      Object.assign(tagR.style, { left: `${x - a.left + 10}px`, right: 'auto', transform: 'none', maxWidth: `${room(a.left + a.width - x)}px` });
      frame = requestAnimationFrame(place);
    }

    const toggle = (btn, key) => { state[key] = !state[key]; btn.classList.toggle('on', state[key]); btn.setAttribute('aria-pressed', String(state[key])); };

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled || !root.contains(b)) return;
      if (b.closest('#sp-src')) { state.source = b.dataset.s; setOn(b.parentElement, b); }
      else if (b.closest('#sp-mode')) { state.adapted = b.dataset.adapted === '1'; setOn(b.parentElement, b); }
      else if (b.closest('#sp-integ')) { state.integration = b.dataset.i; setOn(b.parentElement, b); }
      else if (b.closest('#sp-bands')) { state.bands = +b.dataset.n; setOn(b.parentElement, b); }
      else if (b.closest('#sp-view')) { state.view = b.dataset.v; setOn(b.parentElement, b); applyView(); }
      else if (b.closest('#sp-cmp')) { state.cmp = b.dataset.c; setOn(b.parentElement, b); }
      else if (b.id === 'sp-heat') toggle(b, 'heat');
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
      if (three) hidePatchTip();
      if (sm?.renderer) { if (three) sm.setView(view); else sm.clearView(); }
      layout();
    };
    if (!still) $('#sp-view').closest('.hud-cta-row').hidden = true;
    root.addEventListener('click', onClick);
    $('#sp-cct').addEventListener('input', (e) => {
      useDaylight();
      state.cct = +e.target.value;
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

    // Hover (desktop) & tap (mobile) inspector on the 24-patch canvas
    let tapStart = null;
    const onCanvasMove = (e) => {
      if (e.pointerType !== 'mouse' || dragging) return;
      const idx = hitPatch(e.clientX, e.clientY);
      if (idx >= 0) showPatchTip(idx);
      else if (!pinnedPatch) hidePatchTip();
    };
    const onCanvasLeave = () => {
      if (!pinnedPatch) hidePatchTip();
    };
    const onCanvasDown = (e) => {
      if (e.pointerType === 'mouse') return;
      tapStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onCanvasUp = (e) => {
      if (e.pointerType === 'mouse' || !tapStart || e.pointerId !== tapStart.id) return;
      const s = tapStart;
      tapStart = null;
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) return;
      const idx = hitPatch(e.clientX, e.clientY);
      if (idx >= 0) {
        e.keepHudOpen = true;
        if (pinnedPatch && activePatch === idx) hidePatchTip();
        else { pinnedPatch = true; showPatchTip(idx); }
      } else {
        hidePatchTip();
      }
    };
    const onCanvasContext = (e) => {
      if (e.pointerType !== 'mouse' || window.matchMedia?.('(hover: none)').matches) e.preventDefault();
    };
    canvas.addEventListener('pointermove', onCanvasMove);
    canvas.addEventListener('pointerleave', onCanvasLeave);
    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('pointerup', onCanvasUp);
    canvas.addEventListener('contextmenu', onCanvasContext);

    addEventListener('resize', layout);
    const stageRo = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => layout()) : null;
    stageRo?.observe(stage);
    // the HUD toggle only resizes the shared 3D renderer, so the 24-patch grid listens to the HUD itself and re-centres once the panel has slid
    let settle = 0;
    const hudWatch = new MutationObserver(() => { layout(); clearTimeout(settle); settle = setTimeout(layout, 450); });
    const hudShell = root.querySelector('.hud-shell');
    if (hudShell) hudWatch.observe(hudShell, { attributes: true, attributeFilter: ['class'] });
    cleanup.push(() => { stageRo?.disconnect(); hudWatch.disconnect(); clearTimeout(settle); });
    const offTheme = onThemeChange(() => { drawSpd(); draw(); });
    cleanup.push(() => {
      removeEventListener('resize', layout);
      removeEventListener('keydown', onKey);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onCanvasMove);
      canvas.removeEventListener('pointerleave', onCanvasLeave);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      canvas.removeEventListener('pointerup', onCanvasUp);
      canvas.removeEventListener('contextmenu', onCanvasContext);
      root.removeEventListener('click', onClick);
      offTheme();
      cancelAnimationFrame(frame);
      sm?.clearView?.();
      still?.dispose();
      if (toneMapping !== undefined) sm.renderer.toneMapping = toneMapping;
    });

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
