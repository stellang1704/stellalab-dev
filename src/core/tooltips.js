/**
 * Global fixed-position tooltip & touch long-press module.
 * Mounted explicitly via initTooltips() so importing core helpers has zero global side effects.
 */

const TOUCH_TIP_SEL = 'button[data-tip], button.hud-toggle, button.back-to-top, button.theme-toggle';

let initialized = false;

export function initTooltips() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  let tipEl = null;
  let activeBtn = null;
  const ensureTip = () => {
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'hud-tooltip';
      tipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(tipEl);
    }
    return tipEl;
  };
  const displayTip = (btn, text = btn.dataset.tip) => {
    if (!text) return;
    activeBtn = btn;
    const el = ensureTip();
    el.textContent = text;
    el.classList.add('is-visible');
    const r = btn.getBoundingClientRect();
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width * 0.5 - tw * 0.5));
    const top = r.top - th - 8 >= 8 ? r.top - th - 8 : r.bottom + 8;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  };
  const showTip = (e) => {
    const btn = e.target?.closest?.('button[data-tip]');
    if (!btn || !btn.dataset.tip) return;
    if (e.type === 'pointerover' && (e.pointerType !== 'mouse' || window.matchMedia?.('(hover: none)').matches)) return;
    if (e.type === 'focusin' && !btn.matches?.(':focus-visible')) return;
    displayTip(btn);
  };
  const hideTip = (e) => {
    if (!tipEl || !activeBtn) return;
    if (e?.type === 'pointerout' && e.relatedTarget && activeBtn.contains(e.relatedTarget)) return;
    activeBtn = null;
    tipEl.classList.remove('is-visible');
  };
  document.addEventListener('pointerover', showTip, true);
  document.addEventListener('pointerout', hideTip, true);
  document.addEventListener('focusin', showTip, true);
  document.addEventListener('focusout', hideTip, true);
  document.addEventListener('scroll', hideTip, true);

  // Touch long-press: hold a button to inspect its tooltip; release hides it without firing click.
  let holdTip = null;
  let suppressNextClick = false;
  const clearHoldTip = () => {
    if (!holdTip) return;
    clearTimeout(holdTip.timer);
    if (holdTip.shown) hideTip();
    holdTip = null;
  };
  document.addEventListener('pointerdown', (e) => {
    suppressNextClick = false;
    if (e.pointerType === 'mouse') return;
    clearHoldTip();
    const btn = e.target?.closest?.(TOUCH_TIP_SEL);
    const tipText = btn?.dataset.tip || btn?.querySelector('.hud-toggle-tip, .back-to-top-tip, .theme-toggle-tip')?.textContent || btn?.getAttribute('aria-label');
    if (!btn || !tipText) return;
    const state = { id: e.pointerId, x: e.clientX, y: e.clientY, shown: false, timer: 0 };
    state.timer = setTimeout(() => {
      if (holdTip !== state) return;
      state.shown = true;
      suppressNextClick = true;
      displayTip(btn, tipText);
    }, 380);
    holdTip = state;
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!holdTip || e.pointerId !== holdTip.id) return;
    if (Math.hypot(e.clientX - holdTip.x, e.clientY - holdTip.y) > 10) clearHoldTip();
  }, true);
  document.addEventListener('pointerup', (e) => {
    clearHoldTip();
    if (e.pointerType !== 'mouse') {
      const target = e.target?.closest?.('button, .btn, a');
      if (target) requestAnimationFrame(() => target.blur());
    }
  }, true);
  document.addEventListener('pointercancel', clearHoldTip, true);
  // Always suppress native long-press context menu on touch tooltip targets (even if pointercancel fired first).
  document.addEventListener('contextmenu', (e) => {
    const isTouchCtx = e.pointerType !== 'mouse' || window.matchMedia?.('(hover: none)').matches;
    if (isTouchCtx && e.target?.closest?.(TOUCH_TIP_SEL)) e.preventDefault();
  }, true);
  document.addEventListener('click', (e) => {
    if (!suppressNextClick) return;
    suppressNextClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
