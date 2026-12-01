import { setRouteMetrics } from '../../core/telemetry.js';
import { fmt } from '../../core/ui.js';
import { ARM_SPEC, START_ANGLES_DEG, VALIDATION_CONFIGS_DEG } from '../../math/roboticArmFK.js';

/**
 * Runs the FK-vs-scene-graph validation once, then returns `update()`, which applies the current
 * angles and refreshes overlays, the metrics table and telemetry.
 */
export function createReadout({ arm, angles, overlays, inspector }) {
  let validationMax = 0;
  for (const cfg of VALIDATION_CONFIGS_DEG) {
    cfg.forEach((d, i) => (angles[i] = d));
    arm.setAngles(angles);
    validationMax = Math.max(validationMax, arm.measure(cfg).e);
  }
  START_ANGLES_DEG.forEach((d, i) => (angles[i] = d));
  arm.setAngles(angles);

  const update = (pushTrail = false) => {
    arm.setAngles(angles);
    const m = arm.measure(angles);
    overlays.updateKinematics(m.rad);
    if (pushTrail) overlays.pushTrailPoint(m.pFK);
    document.getElementById('ra-metrics').innerHTML = `
      <tr><td>P_FK (pure JS)</td><td>${m.pFK.map((x) => x.toFixed(4)).join(', ')}</td></tr>
      <tr><td>P_three (matrixWorld)</td><td>${m.pThree.map((x) => x.toFixed(4)).join(', ')}</td></tr>
      <tr><td>e = ‖P_FK − P_three‖₂</td><td class="${m.e <= 1e-5 ? 'pass' : 'fail'}">${fmt(m.e)} m</td></tr>
      <tr><td>max e (${VALIDATION_CONFIGS_DEG.length} configs)</td><td class="${validationMax <= 1e-5 ? 'pass' : 'fail'}">${fmt(validationMax)} m</td></tr>`;
    ARM_SPEC.joints.forEach((_, i) => { document.getElementById(`ra-o${i}`).textContent = `${Math.round(angles[i])}°`; });
    inspector.refresh();
    setRouteMetrics('robotic-arm', { anglesDeg: [...angles], pFK: m.pFK, pThree: m.pThree, fkError: m.e, fkErrorValidationMax: validationMax });
  };

  return update;
}
