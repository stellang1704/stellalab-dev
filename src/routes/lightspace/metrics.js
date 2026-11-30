import * as THREE from 'three';
import { setRouteMetrics } from '../../core/telemetry.js';
import { fmt } from '../../core/ui.js';

/** Returns `publish()`, which writes the live checks to the HUD table and telemetry. */
export function createMetrics({ renderer, root, state, surfaces, test }) {
  const publish = () => {
    const aoMapNullAll = surfaces.aoMapsCleared();
    const lightMapOnUv1 = surfaces.meshes.every((m) => m.material.lightMap?.channel === 1 && !!m.geometry.attributes.uv1);
    setRouteMetrics('lightspace', {
      scenario: state.scenario, heatmap: state.heat, aoMapNullAll, lightMapOnUv1,
      toneMapping: renderer.toneMapping === THREE.ACESFilmicToneMapping ? 'ACESFilmic' : renderer.toneMapping,
      outputColorSpace: renderer.outputColorSpace,
      pointLightTest: {
        maxAbsError: test.maxAbsError, distanceMaxAbsError: test.distanceMaxAbsError,
        angleMaxAbsError: test.angleMaxAbsError, exponent: test.exponent, absoluteRatio: test.absoluteRatio,
      },
    });
    const ok = (b) => `<span class="${b ? 'pass' : 'fail'}">${b ? 'PASS' : 'FAIL'}</span>`;
    root.querySelector('#ls-metrics').innerHTML = `
      <tr><td>aoMap = null (all materials)</td><td>${ok(aoMapNullAll)}</td></tr>
      <tr><td>lightMap on uv1</td><td>${ok(lightMapOnUv1)}</td></tr>
      <tr><td>1/d² sweep max |Δ| (GPU)</td><td>${fmt(test.distanceMaxAbsError)}</td></tr>
      <tr><td>cos θ sweep max |Δ| (GPU)</td><td>${fmt(test.angleMaxAbsError)}</td></tr>
      <tr><td>fitted exponent k (expect −2)</td><td>${fmt(test.exponent, 5)}</td></tr>
      <tr><td>measured / (albedo/π·I/d²)</td><td>${fmt(test.absoluteRatio, 5)}</td></tr>`;
  };
  return publish;
}
