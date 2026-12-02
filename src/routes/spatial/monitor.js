import { SCAN_SECTORS, sampleSpectralColormap } from '../../math/spatialImagingMath.js';
import { SENSOR } from './constants.js';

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
      <span class="si-pip-title">Z-DEPTH · <span id="si-pip-sector">TEST</span></span>
      <button id="si-pip-close" class="si-pip-close" type="button" aria-label="Hide Z-Depth Feed">&times;</button>
    </div>
    <button type="button" class="si-pip-canvas-wrap" aria-expanded="false" aria-label="Enlarge depth image">
      <canvas id="si-depth-canvas" width="160" height="120"></canvas>
    </button>
    <div class="si-pip-scale">
      <span id="si-pip-near" title="Nearest depth">–</span>
      <span class="si-pip-bar" aria-hidden="true"></span>
      <span id="si-pip-far" title="Farthest depth">–</span>
    </div>`;
  let onLayoutChange = null;
  const imageBtn = pip.querySelector('.si-pip-canvas-wrap');
  imageBtn.addEventListener('click', () => {
    const expanded = pip.classList.toggle('is-expanded');
    imageBtn.setAttribute('aria-expanded', String(expanded));
    imageBtn.setAttribute('aria-label', expanded ? 'Shrink depth image' : 'Enlarge depth image');
    onLayoutChange?.();
  });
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
    pip.querySelector('#si-pip-sector').textContent = state.mode === 'cal' ? 'TEST' : meta.id.toUpperCase();
    pip.querySelector('#si-pip-near').textContent = `${stats.minDepth.toFixed(1)} m`;
    pip.querySelector('#si-pip-far').textContent = `${stats.maxDepth.toFixed(1)} m`;
  };

  return {
    bottomLeft,
    pipRow,
    pip,
    animBtn,
    draw,
    set onLayoutChange(fn) {
      onLayoutChange = fn;
    },
  };
}
