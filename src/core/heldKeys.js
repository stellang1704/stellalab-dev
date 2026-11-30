/**
 * Tracks the keys currently held down. With `skipInputs`, presses inside form fields are
 * ignored (sliders excepted: they keep focus after a drag and take no typing); releases are always honoured. Losing window focus releases everything,
 * because keyup never arrives then.
 */
export function createHeldKeys({ skipInputs = false, target = window } = {}) {
  const keys = new Set();
  const onDown = (e) => {
    if (!skipInputs || e.target?.tagName !== 'INPUT' || e.target.type === 'range') keys.add(e.code);
  };
  const onUp = (e) => keys.delete(e.code);
  const onBlur = () => keys.clear();
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);
  return {
    keys,
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
      keys.clear();
    },
  };
}
