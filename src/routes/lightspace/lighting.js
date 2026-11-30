import * as THREE from 'three';
import { gsap } from 'gsap';
import { LIGHTING_SCENARIOS } from '../../math/lightspaceMath.js';
import { sunDirection } from './geometry.js';

/**
 * Owns the sun, sky fill and cove light, plus the scenario buttons and sun sliders.
 * `publish` refreshes the metrics table once a scenario has settled.
 */
export function createLighting({ scene, root, state, surfaces, publish }) {
  const sun = new THREE.DirectionalLight(0xfff1dd, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x6b5a48, 0);
  scene.add(hemi);
  const cove = new THREE.PointLight(0xffc78a, 0, 0, 2);
  cove.position.set(-2, 5.4, -1);
  scene.add(cove);

  const azSlider = root.querySelector('#ls-az');
  const elSlider = root.querySelector('#ls-el');
  const azOut = root.querySelector('#ls-az-o');
  const elOut = root.querySelector('#ls-el-o');
  let tween = null;

  const applySun = () => {
    const s = LIGHTING_SCENARIOS[state.scenario];
    const dir = sunDirection(state.az, state.el);
    sun.position.copy(dir.multiplyScalar(25));
    const horizonFade = THREE.MathUtils.smoothstep(state.el, 0, 12);
    sun.intensity = 3.0 * horizonFade;
    sun.visible = horizonFade > 0.001;
    // Delta-fill only for the deviation from the canonical baked angle (avoid double-counting the baked sky)
    const dev = s.sun ? Math.abs(state.el - s.sunElevationDeg) / 90 : 0;
    hemi.intensity = 0.6 * dev * horizonFade;
    azOut.textContent = `${Math.round(state.az)}°`;
    elOut.textContent = `${Math.round(state.el)}°`;
  };
  const setScenario = (id, animate = true) => {
    const s = LIGHTING_SCENARIOS[id];
    state.scenario = id;
    surfaces.applyLightmap(id);
    const bg = new THREE.Color(id === 'night' ? 0x0b0f1a : id === 'golden' ? 0xd99a6c : id === 'midday' ? 0xaec6de : 0x9fb6cc);
    sun.color.set(id === 'golden' ? 0xffb070 : id === 'midday' ? 0xfff8ef : 0xfff1dd);
    scene.fog.color = scene.background;

    tween?.kill();
    if (!animate) {
      state.az = s.sunAzimuthDeg;
      state.el = s.sunElevationDeg;
      azSlider.value = state.az;
      elSlider.value = state.el;
      cove.intensity = s.coveLed * 25;
      scene.background.copy(bg);
      applySun();
      publish();
      return;
    }

    gsap.to(cove, { intensity: s.coveLed * 25, duration: 0.8, ease: 'power2.inOut' });
    gsap.to(scene.background, { r: bg.r, g: bg.g, b: bg.b, duration: 0.8, ease: 'power2.inOut' });
    tween = gsap.to(state, {
      az: s.sunAzimuthDeg,
      el: s.sunElevationDeg,
      duration: 0.8,
      ease: 'power2.inOut',
      onUpdate: () => {
        azSlider.value = Math.round(state.az);
        elSlider.value = Math.round(state.el);
        applySun();
      },
      onComplete: publish,
    });
  };

  root.querySelector('#ls-scen').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    root.querySelectorAll('#ls-scen button').forEach((x) => x.classList.toggle('on', x === b));
    setScenario(b.dataset.s);
  });
  // Dragging a slider leaves the curated scenario unless it lands exactly on one.
  const onSlide = (key, value) => {
    tween?.kill();
    state[key] = value;
    const match = Object.values(LIGHTING_SCENARIOS).find(
      (s) => s.sunAzimuthDeg === state.az && s.sunElevationDeg === state.el,
    );
    root.querySelectorAll('#ls-scen button').forEach((b) => b.classList.toggle('on', b.dataset.s === match?.id));
    applySun();
  };
  azSlider.addEventListener('input', (e) => onSlide('az', +e.target.value));
  elSlider.addEventListener('input', (e) => onSlide('el', +e.target.value));

  return {
    setScenario,
    dispose() {
      tween?.kill();
      gsap.killTweensOf([cove, scene.background]);
    },
  };
}
