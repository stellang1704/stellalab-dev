import { RES_PRESETS } from './constants.js';

/** Mirrors the drone state into the HUD sliders. */
export function createFlightHud({ root, state, rig }) {
  const { drone } = rig;
  const altSlider = root.querySelector('#si-alt');
  const altOut = root.querySelector('#si-alt-o');
  const pitchSlider = root.querySelector('#si-pitch');
  const yawSlider = root.querySelector('#si-yaw');
  const pitchOut = root.querySelector('#si-pitch-o');
  const yawOut = root.querySelector('#si-yaw-o');
  const strideSlider = root.querySelector('#si-stride');
  const strideOut = root.querySelector('#si-stride-o');

  const distSlider = root.querySelector('#si-dist');
  const angleSlider = root.querySelector('#si-angle');
  const wrongDepthBtn = root.querySelector('#si-wrong-depth');

  const syncControlsUI = () => {
    distSlider.value = state.calDist;
    root.querySelector('#si-dist-o').textContent = `${state.calDist.toFixed(1)} m`;
    angleSlider.value = state.tilt;
    root.querySelector('#si-angle-o').textContent = `${state.tilt}°`;
    wrongDepthBtn.classList.toggle('on', state.wrongDepth);
    wrongDepthBtn.setAttribute('aria-pressed', String(state.wrongDepth));
    state.alt = drone.position.y;
    altSlider.value = state.alt.toFixed(1);
    altOut.textContent = `${state.alt.toFixed(1)} m`;
    pitchSlider.value = Math.round(state.pitch);
    yawSlider.value = Math.round(state.yaw);
    pitchOut.textContent = `${Math.round(state.pitch)}°`;
    yawOut.textContent = `${Math.round(state.yaw)}°`;
    strideSlider.value = state.resIndex;
    strideOut.textContent = (RES_PRESETS[state.resIndex] || RES_PRESETS[1]).label;
    rig.applyGimbal(state);
  };

  const setCalibrationPose = () => {
    rig.syncGimbalNodes();
    const { x, y, z } = rig.calibrationPosition();
    drone.position.set(x, y, z);
    drone.rotation.set(0, 0, 0);
    state.alt = y;
    state.pitch = 0;
    state.yaw = 0;
    syncControlsUI();
  };

  return { altSlider, strideSlider, strideOut, syncControlsUI, setCalibrationPose };
}
