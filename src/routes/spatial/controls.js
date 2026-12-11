import { assessResolutionRisk, RES_PRESETS } from './constants.js';

/** Thin DOM input adapter forwarding Spatial HUD events to the Spatial Session module. */
export function bindControls({ root, state, renderer, monitor, scanner, session }) {
  const { pip, animBtn } = monitor;
  const strideSlider = root.querySelector('#si-stride');
  const strideOut = root.querySelector('#si-stride-o');
  let confirmedHighRes = false;

  root.querySelector('#si-tilt').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) session.setTargetPreset(+b.dataset.t);
  });

  for (const [id, key] of [['dist', 'calDist'], ['angle', 'tilt']]) {
    root.querySelector(`#si-${id}`).addEventListener('input', (e) => {
      session.setTargetParam(key, +e.target.value);
    });
  }

  root.querySelector('#si-wrong-depth').addEventListener('click', () => session.toggleWrongDepth());
  root.querySelector('#si-noise').addEventListener('click', () => session.toggleNoise());

  root.querySelector('#si-overlays').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'si-wire-toggle') session.setGroundTruth(!state.showGroundTruth);
    else if (b.id === 'si-pip-toggle') session.setPipVisible(!state.showPip, { manual: true });
  });

  root.querySelector('#si-style').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) session.setHologram(b.dataset.style === 'holo');
  });

  animBtn.addEventListener('click', () => session.toggleAnimPaused());
  pip.querySelector('#si-pip-close').addEventListener('click', () => session.setPipVisible(false, { manual: true }));

  root.querySelector('#si-sector').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) session.activateScanSector(b.dataset.s);
  });

  root.querySelector('#si-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m === 'cal') session.transitionToCal(state.tilt);
    else session.activateScanSector(state.sector);
  });

  root.querySelector('#si-alt').addEventListener('input', (e) => session.setAltitude(+e.target.value));
  for (const axis of ['pitch', 'yaw']) {
    root.querySelector(`#si-${axis}`).addEventListener('input', (e) => session.setGimbal(axis, +e.target.value));
  }

  const showResolutionWarning = (nextIdx, message) => {
    root.querySelector('.si-res-modal')?.remove();
    const prevIdx = state.resIndex;
    const nextPreset = RES_PRESETS[nextIdx] || RES_PRESETS[1];
    const prevPreset = RES_PRESETS[prevIdx] || RES_PRESETS[1];
    const modal = document.createElement('div');
    modal.className = 'si-res-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const ptsK = Math.round((nextPreset.w * nextPreset.h) / 1000);
    modal.innerHTML = `
      <div class="si-res-card">
        <div class="si-res-head">
          <span class="si-res-kicker"><i aria-hidden="true"></i>PERFORMANCE // HIGH-RES SCAN</span>
          <span class="si-res-badge">${nextPreset.label} · ~${ptsK.toLocaleString()}k pts</span>
        </div>
        <p class="si-res-msg">${message}</p>
        <div class="si-res-actions">
          <button type="button" data-act="keep">Keep ${prevPreset.label}</button>
          <button type="button" data-act="go" class="on">Continue</button>
        </div>
      </div>`;
    modal.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (!btn && ev.target !== modal) return;
      const act = btn?.dataset.act || 'keep';
      modal.remove();
      if (act === 'go') {
        confirmedHighRes = true;
        session.applyResolution(nextIdx);
      } else {
        strideSlider.value = prevIdx;
        strideOut.textContent = prevPreset.label;
      }
    });
    root.appendChild(modal);
  };

  strideSlider.addEventListener('input', (e) => {
    const nextIdx = +e.target.value;
    const preset = RES_PRESETS[nextIdx] || RES_PRESETS[1];
    const risk = !confirmedHighRes ? assessResolutionRisk(preset, { lastScanMs: scanner.lastScanMs, renderer }) : null;
    if (risk) {
      strideOut.textContent = preset.label;
      showResolutionWarning(nextIdx, risk);
      return;
    }
    session.applyResolution(nextIdx);
  });
}
