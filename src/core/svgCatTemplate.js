/**
 * 24×16 Crisp SVG Pixel Cat Component & Squad Generator.
 * Built directly from user-defined 24×16 reference prototype with curved tail animation.
 */

export const SVG_CAT_DIMENSIONS = {
  width: 24,
  height: 16,
};

export const SVG_EYE_COLOR = '#E6F4FF';

/**
 * Generates markup for an individual 24×16 crisp pixel-art cat.
 *
 * @param {Object} options
 * @param {string} [options.color='#826DF6'] - CSS color for body coat
 * @param {string|number} [options.delay='0s'] - Animation delay in seconds for stride & tail sync
 * @param {string} [options.className=''] - Additional CSS classes
 * @returns {string} Inline SVG markup wrapped in .cat-anim-wrapper > .cat-svg-slot
 */
export function generateCatSvgMarkup({
  color = '#826DF6',
  delay = '0s',
  className = '',
} = {}) {
  const delayStr = typeof delay === 'number' ? `${delay}s` : delay;
  const classAttr = className ? ` ${className}` : '';

  return `<div class="cat-anim-wrapper${classAttr}" style="--cat-color: ${color}; --cat-delay: ${delayStr};">
    <div class="cat-svg-slot">
      <svg width="24" height="16" viewBox="0 0 24 16" fill="none" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" class="pixel-cat-svg" aria-hidden="true">
        <!-- Ears & Crown -->
        <rect x="13" y="1" width="2" height="1" fill="var(--cat-color)" />
        <rect x="20" y="1" width="2" height="1" fill="var(--cat-color)" />
        <rect x="13" y="2" width="3" height="1" fill="var(--cat-color)" />
        <rect x="19" y="2" width="3" height="1" fill="var(--cat-color)" />

        <!-- Ear Highlight (Matched to coat color) -->
        <rect class="ear-highlight" x="15" y="2" width="1" height="1" fill="var(--cat-color)" />

        <!-- Body & Head -->
        <g class="cat-body">
          <!-- Head -->
          <rect class="cat-head" x="13" y="3" width="9" height="6" fill="var(--cat-color)" />
          <!-- Torso -->
          <rect class="cat-torso" x="7" y="9" width="11" height="4" fill="var(--cat-color)" />
        </g>

        <!-- Glowing Eyes -->
        <g class="cat-eyes">
          <rect x="16" y="5" width="1" height="1" fill="#E6F4FF" />
          <rect x="20" y="5" width="1" height="1" fill="#E6F4FF" />
        </g>

        <!-- Curved Pixel Tail Frame A (Synced Run Movement) -->
        <g class="cat-tail tail-a">
          <rect x="7" y="8" width="1" height="1" fill="var(--cat-color)" />
          <rect x="6" y="7" width="1" height="2" fill="var(--cat-color)" />
          <rect x="5" y="5" width="1" height="2" fill="var(--cat-color)" />
          <rect x="4" y="4" width="1" height="2" fill="var(--cat-color)" />
          <rect x="4" y="3" width="1" height="1" fill="var(--cat-color)" />
          <rect x="5" y="2" width="2" height="1" fill="var(--cat-color)" />
        </g>

        <!-- Curved Pixel Tail Frame B (Synced Run Movement) -->
        <g class="cat-tail tail-b">
          <rect x="7" y="9" width="1" height="1" fill="var(--cat-color)" />
          <rect x="6" y="8" width="1" height="2" fill="var(--cat-color)" />
          <rect x="5" y="6" width="1" height="2" fill="var(--cat-color)" />
          <rect x="4" y="5" width="1" height="2" fill="var(--cat-color)" />
          <rect x="4" y="4" width="1" height="1" fill="var(--cat-color)" />
          <rect x="5" y="3" width="2" height="1" fill="var(--cat-color)" />
        </g>

        <!-- Legs Frame A (Contact) -->
        <g class="cat-legs legs-a">
          <rect x="7" y="13" width="2" height="2" fill="var(--cat-color)" />
          <rect x="10" y="13" width="2" height="2" fill="var(--cat-color)" />
          <rect x="14" y="13" width="2" height="2" fill="var(--cat-color)" />
          <rect x="17" y="13" width="1" height="2" fill="var(--cat-color)" />
        </g>

        <!-- Legs Frame B (Stride) -->
        <g class="cat-legs legs-b">
          <rect x="6" y="13" width="2" height="2" fill="var(--cat-color)" />
          <rect x="11" y="13" width="2" height="1" fill="var(--cat-color)" />
          <rect x="13" y="13" width="2" height="1" fill="var(--cat-color)" />
          <rect x="18" y="13" width="2" height="2" fill="var(--cat-color)" />
        </g>
      </svg>
    </div>
  </div>`;
}

/**
 * Generates markup for the 3-cat staggered squad track and glowing ground baseline.
 * @returns {string} HTML markup containing the 3-cat track and ground line
 */
export function generateSquadMarkup() {
  const catLead = generateCatSvgMarkup({
    color: '#826DF6',
    delay: '0s',
    className: 'cat-lead',
  });

  const catMiddle = generateCatSvgMarkup({
    color: '#A899FA',
    delay: '0.14s',
    className: 'cat-middle',
  });

  const catRear = generateCatSvgMarkup({
    color: '#5B46D6',
    delay: '0.28s',
    className: 'cat-rear',
  });

  return `<div id="loader-cat-track" class="mode-loop">
  ${catLead}
  ${catMiddle}
  ${catRear}
</div>
<div class="loader-ground-line"></div>`;
}
