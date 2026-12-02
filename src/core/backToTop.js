/**
 * Shared "Back to top" floating button helper for scrollable routes.
 * Aligns the button next to the right edge and bottom edge of the anchor element.
 */

export function renderBackToTopButton(id) {
  return `
    <button type="button" class="back-to-top" id="${id}" aria-label="Back to top">
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" />
      </svg>
      <span class="back-to-top-tip" aria-hidden="true">Back to top</span>
    </button>
  `;
}

/**
 * Attaches scroll, resize, and click handlers for a floating back-to-top button.
 * @param {HTMLElement} root
 * @param {string} buttonSelector
 * @param {() => HTMLElement | null} getAnchor
 * @returns {{ update: () => void, destroy: () => void }}
 */
export function attachBackToTop(root, buttonSelector, getAnchor) {
  const topBtn = root.querySelector(buttonSelector);
  if (!topBtn) {
    return { update() {}, destroy() {} };
  }

  const update = () => {
    const anchor = getAnchor();
    const btnWidth = topBtn.offsetWidth || 42;
    const rect = anchor ? anchor.getBoundingClientRect() : null;
    const fitsSide = Boolean(rect) && window.innerWidth > 900 && rect.right + 16 + btnWidth <= window.innerWidth - 16;
    const scrollable = window.scrollY > 120 || document.documentElement.scrollHeight > window.innerHeight + 120;

    root.classList.toggle('has-back-to-top-pad', !fitsSide && scrollable);
    topBtn.classList.remove('is-stacked');

    if (!fitsSide) {
      const footerTop = document.querySelector('.site-footer')?.getBoundingClientRect().top ?? window.innerHeight;
      const clampedBottom = Math.max(24, Math.round(window.innerHeight - footerTop + 20));
      const alignedLeft = rect
        ? Math.round(Math.max(16, Math.min(rect.right - btnWidth, window.innerWidth - btnWidth - 16)))
        : Math.max(16, window.innerWidth - btnWidth - 18);
      topBtn.classList.toggle('is-visible', window.scrollY > 120);
      topBtn.classList.add('tip-left');
      topBtn.style.marginRight = '';
      topBtn.style.right = '';
      topBtn.style.left = `${alignedLeft}px`;
      topBtn.style.bottom = `${clampedBottom}px`;
      return;
    }

    topBtn.classList.toggle('is-visible', window.scrollY > 120);
    const clampedBottom = Math.max(28, window.innerHeight - rect.bottom);
    const clampedLeft = Math.min(rect.right + 16, window.innerWidth - btnWidth - 16);
    topBtn.style.marginRight = '';
    topBtn.style.right = '';
    topBtn.style.bottom = `${clampedBottom}px`;
    topBtn.style.left = `${clampedLeft}px`;
    topBtn.classList.toggle('tip-left', clampedLeft + btnWidth + 110 > window.innerWidth);
  };

  const onClick = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  topBtn.addEventListener('click', onClick);
  update();

  return {
    update,
    destroy() {
      root.classList.remove('has-back-to-top-pad');
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      topBtn.removeEventListener('click', onClick);
    },
  };
}
