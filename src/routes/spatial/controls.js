import { gsap } from 'gsap';
import { Vector3 } from 'three';
import { assessResolutionRisk, CAL_DIST, RES_PRESETS } from './constants.js';

/** Wires the HUD buttons and sliders, including the high-resolution warning dialog. */
export function bindControls({ root, state, renderer, monitor, rig, scanner, modes, dioramas, hud }) {
  const { pip, animBtn } = monitor;
  const { altSlider, strideSlider, strideOut } = hud;
  let confirmedHighRes = false;

  /** Re-runs the accuracy test for the current target pose. */
  const retest = () => {
    scanner.calibrate();
    scanner.renderMetrics();
    modes.syncSectorVisibility();
  };

  root.querySelector('#si-tilt').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.calDist = CAL_DIST; // the presets are the 5 m reference poses
    state.tilt = +b.dataset.t;
    if (state.mode === 'scan') modes.transitionToCal(state.tilt);
    else retest();
  });

  for (const [id, key] of [['dist', 'calDist'], ['angle', 'tilt']]) {
    root.querySelector(`#si-${id}`).addEventListener('input', (e) => {
      state[key] = +e.target.value;
      retest();
    });
  }

  root.querySelector('#si-wrong-depth').addEventListener('click', () => {
    state.wrongDepth = !state.wrongDepth;
    retest();
  });

  root.querySelector('#si-overlays').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'si-wire-toggle') {
      state.showGroundTruth = !state.showGroundTruth;
      b.classList.toggle('on', state.showGroundTruth);
      dioramas.setGroundTruthVisible(state.showGroundTruth);
    } else if (b.id === 'si-pip-toggle') {
      state.showPip = !state.showPip;
      b.classList.toggle('on', state.showPip);
      pip.classList.toggle('is-hidden', !state.showPip);
      if (state.showPip) scanner.redrawMonitor();
    }
  });

  root.querySelector('#si-style').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.hologram = b.dataset.style === 'holo';
    modes.syncHologram();
  });

  animBtn.addEventListener('click', () => {
    state.animPaused = !state.animPaused;
    animBtn.classList.toggle('is-paused', state.animPaused);
    animBtn.setAttribute('aria-pressed', String(state.animPaused));
    animBtn.querySelector('.si-anim-label').textContent = state.animPaused ? 'Resume Anim' : 'Pause Anim';
    if (!state.animPaused && state.mode === 'scan') scanner.scan();
  });

  pip.querySelector('#si-pip-close').addEventListener('click', () => {
    state.showPip = false;
    pip.classList.add('is-hidden');
    root.querySelector('#si-pip-toggle').classList.remove('on');
  });

  root.querySelector('#si-sector').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    modes.activateScanSector(b.dataset.s);
  });

  root.querySelector('#si-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    root.querySelectorAll('#si-mode button').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.m === 'cal') {
      modes.transitionToCal(state.tilt);
    } else {
      modes.activateScanSector(state.sector);
    }
  });

  // These sliders only show in diorama mode. Each cancels just its own part of a running transition.
  const applyScanInput = () => {
    hud.syncControlsUI();
    scanner.scan();
  };

  altSlider.addEventListener('input', (e) => {
    gsap.killTweensOf(rig.drone.position, 'y');
    const climb = new Vector3(0, +e.target.value - rig.drone.position.y, 0);
    dioramas.moveDrone(state.sector, rig.drone.position, climb);
    applyScanInput();
  });

  for (const id of ['pitch', 'yaw']) {
    root.querySelector(`#si-${id}`).addEventListener('input', (e) => {
      gsap.killTweensOf(state, id);
      state[id] = +e.target.value;
      applyScanInput();
    });
  }

  const applyResolution = (resIdx) => {
    scanner.setResolution(resIdx);
    hud.syncControlsUI();
    if (state.mode === 'cal') {
      scanner.calibrate(state.tilt);
      scanner.renderMetrics();
    } else {
      scanner.scan();
    }
  };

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
        applyResolution(nextIdx);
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
    applyResolution(nextIdx);
  });
}
