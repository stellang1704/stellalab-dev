// Text for the projection consistency table. Pure functions so the formatting is unit-tested.
const MINUS = '\u2212';

/** Scientific notation with 2 significant digits; a value at float round-off is shown as a bound, never as a bare 0. */
export const formatRmse = (m) => (m < 1e-12 ? '< 1e-12 m (float round-off)' : `${m.toExponential(1)} m`);

/** Signed relative error of a measured span against its truth, plus its cause: the pixel footprint of the sampling grid. */
export function formatSpan({ measured, truth, footprint, resolution: [w, h] }) {
  const pct = ((measured - truth) / truth) * 100;
  const sign = pct < 0 ? MINUS : pct > 0 ? '+' : '';
  const within = Math.abs(measured - truth) <= 2 * footprint;
  return `${measured.toFixed(4)} m · ${sign}${Math.abs(pct).toFixed(1)} % · ${within ? 'within about 1' : 'beyond 1'} pixel footprint (${footprint.toFixed(3)} m) per edge at ${w}×${h}`;
}

export const RMSE_NOTE = 'Float depth, no sensor noise → this checks projection invertibility, not sensor accuracy.';
