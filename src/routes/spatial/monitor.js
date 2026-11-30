import { SCAN_SECTORS, sampleSpectralColormap } from '../../math/spatialImagingMath.js';
import { CAL_DIST, RES_PRESETS, SENSOR } from './constants.js';

/** Floating 2D Z-depth feed and the traffic animation toggle in the bottom-left corner. */
export function createMonitor(root) {
  const bottomLeft = document.createElement('div');
  bottomLeft.className = 'si-bottom-left';
  const pipRow = document.createElement('div');
  pipRow.className = 'si-pip-row';
  bottomLeft.appendChild(pipRow);
  root.appendChild(bottomLeft);

  // Floating 2D Z-Depth Sensor Feed monitor
  const pip = document.createElement('div');
  pip.className = 'si-depth-pip';
  pip.innerHTML = `
    <div class="si-pip-head">
      <span class="si-pip-title">SENSOR // 2D Z-DEPTH</span>
      <button id="si-pip-close" class="si-pip-close" type="button" aria-label="Hide Z-Depth Feed">&times;</button>
    </div>
    <div class="si-pip-canvas-wrap">
      <canvas id="si-depth-canvas" width="160" height="120"></canvas>
    </div>
    <div class="si-pip-meta">
      <span id="si-pip-range">D: 0.0–0.0 m</span>
      <span id="si-pip-res">320×240 @ 1x</span>
    </div>
    <div class="si-pip-meta">
      <span id="si-pip-rays">0 rays</span>
      <span id="si-pip-sector">CAL // 4×3M</span>
    </div>
    <div class="si-pip-meta">
      <span id="si-pip-gps" class="muted">DIST 5.0 m · 0°</span>
    </div>
    <div class="si-pip-bar" aria-hidden="true"></div>`;
  pipRow.appendChild(pip);

  // Floating viewport toggle for Diorama traffic animation & live re-scan
  const animBtn = document.createElement('button');
  animBtn.id = 'si-anim-toggle';
  animBtn.type = 'button';
  animBtn.className = 'si-anim-pill is-hidden';
  animBtn.setAttribute('aria-pressed', 'false');
  animBtn.dataset.tip = 'Pause or resume diorama traffic animation and live re-scan';
  animBtn.innerHTML = `<span class="si-anim-dot" aria-hidden="true"></span><span class="si-anim-label">Pause Anim</span>`;
  pipRow.appendChild(animBtn);

  const pipCanvas = pip.querySelector('#si-depth-canvas');
  const pipCtx = pipCanvas.getContext('2d');
  const pipW = 160;
  const pipH = 120;
  const pipImg = pipCtx.createImageData(pipW, pipH);

  const draw = (stats, { state, depth, width, height }) => {
    if (!state.showPip) return;
    const span = Math.max(stats.maxDepth - stats.minDepth, 0.25);
    const data = pipImg.data;
    const rgbTmp = [0, 0, 0];
    for (let py = 0; py < pipH; py++) {
      const sy = Math.floor((py * height) / pipH);
      for (let px = 0; px < pipW; px++) {
        const sx = Math.floor((px * width) / pipW);
        const d = depth[sy * width + sx];
        const off = (py * pipW + px) * 4;
        if (!(d > 0) || d > SENSOR.far * 0.99) {
          data[off] = 8;
          data[off + 1] = 11;
          data[off + 2] = 18;
          data[off + 3] = 255;
        } else {
          const norm = 1.0 - Math.min(Math.max((d - stats.minDepth) / span, 0), 1);
          sampleSpectralColormap(norm, rgbTmp, 0);
          data[off] = (rgbTmp[0] * 255) | 0;
          data[off + 1] = (rgbTmp[1] * 255) | 0;
          data[off + 2] = (rgbTmp[2] * 255) | 0;
          data[off + 3] = 255;
        }
      }
    }
    pipCtx.putImageData(pipImg, 0, 0);
    // Crisp center reticle
    pipCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    pipCtx.lineWidth = 1;
    pipCtx.beginPath();
    pipCtx.moveTo(pipW / 2 - 8, pipH / 2);
    pipCtx.lineTo(pipW / 2 + 8, pipH / 2);
    pipCtx.moveTo(pipW / 2, pipH / 2 - 8);
    pipCtx.lineTo(pipW / 2, pipH / 2 + 8);
    pipCtx.stroke();

    const meta = SCAN_SECTORS[state.sector] || SCAN_SECTORS.fr;
    pip.querySelector('#si-pip-sector').textContent = state.mode === 'cal' ? 'CAL // 4×3M' : meta.code;
    pip.querySelector('#si-pip-gps').textContent = state.mode === 'cal' ? `DIST ${CAL_DIST.toFixed(1)} m · ${state.tilt}°` : meta.gps;
    pip.querySelector('#si-pip-range').textContent = `D: ${stats.minDepth.toFixed(1)}–${stats.maxDepth.toFixed(1)} m`;
    const resLabel = (RES_PRESETS[state.resIndex] || RES_PRESETS[1]).label;
    pip.querySelector('#si-pip-res').textContent = `${resLabel} @ ${state.stride}x`;
    pip.querySelector('#si-pip-rays').textContent = `${stats.validCount.toLocaleString()} rays`;
  };

  return { bottomLeft, pipRow, pip, animBtn, draw };
}
