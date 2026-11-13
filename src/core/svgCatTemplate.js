/**
 * 24×16 Crisp SVG Pixel Cat Component & Squad Generator.
 * Replaces canvas 2D loop with pure declarative SVG + CSS step animations.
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
 * @param {string} [options.delay='0s'] - Animation delay for stride & tail sync
 * @param {number} [options.scale=4] - Pixel scale multiplier (e.g. 4 => 96x64px, 3 => 72x48px)
 * @param {string} [options.className=''] - Additional CSS classes
 * @returns {string} Inline SVG markup
 */
export function generateCatSvgMarkup({
  color = '#826DF6',
  delay = '0s',
  scale = 4,
  className = '',
} = {}) {
  const width = SVG_CAT_DIMENSIONS.width * scale;
  const height = SVG_CAT_DIMENSIONS.height * scale;

  return `<svg class="cat-svg ${className}".trim() viewBox="0 0 24 16" width="${width}" height="${height}" shape-rendering="crispEdges" style="--cat-color: ${color}; --cat-delay: ${delay};">
  <!-- Torso & Head Base (uses var(--cat-color)) -->
  <g class="cat-body" fill="var(--cat-color, #826DF6)">
    <!-- Ears -->
    <rect x="15" y="1" width="1" height="1" />
    <rect x="14" y="2" width="3" height="1" />
    <rect x="18" y="2" width="1" height="1" />
    <rect x="18" y="3" width="2" height="1" />
    <!-- Head -->
    <rect x="14" y="3" width="4" height="1" />
    <rect x="13" y="4" width="8" height="1" />
    <rect x="13" y="5" width="8" height="1" />
    <rect x="13" y="6" width="9" height="1" />
    <rect x="14" y="7" width="8" height="1" />
    <rect x="14" y="8" width="6" height="1" />
    <!-- Neck & Torso -->
    <rect x="6" y="6" width="9" height="1" />
    <rect x="6" y="7" width="10" height="3" />
    <rect x="7" y="10" width="8" height="1" />
  </g>

  <!-- Ear Inner Highlight -->
  <rect class="ear-highlight" x="15" y="2" width="1" height="1" fill="#C4B5FD" />

  <!-- Collar Accent -->
  <rect class="cat-collar" x="14" y="8" width="2" height="1" fill="#6FD3FF" />

  <!-- Crisp Glowing Eyes #E6F4FF in 3/4 perspective -->
  <g class="cat-eyes" fill="#E6F4FF">
    <rect x="16" y="5" width="2" height="1" />
    <rect x="19" y="5" width="1" height="1" />
  </g>

  <!-- Curved Tail Frame A (Anchored to Torso at (6,7)) -->
  <g class="cat-tail tail-a" fill="var(--cat-color, #826DF6)">
    <rect x="5" y="7" width="1" height="1" />
    <rect x="4" y="7" width="1" height="1" />
    <rect x="3" y="6" width="1" height="1" />
    <rect x="2" y="5" width="1" height="1" />
    <rect x="2" y="4" width="1" height="1" />
    <rect x="3" y="3" width="1" height="1" />
    <rect x="4" y="2" width="1" height="1" />
    <rect x="5" y="2" width="1" height="1" />
  </g>

  <!-- Curved Tail Frame B (Anchored to Torso at (6,7), swayed down 1px at tip) -->
  <g class="cat-tail tail-b" fill="var(--cat-color, #826DF6)">
    <rect x="5" y="8" width="1" height="1" />
    <rect x="4" y="8" width="1" height="1" />
    <rect x="3" y="7" width="1" height="1" />
    <rect x="2" y="6" width="1" height="1" />
    <rect x="2" y="5" width="1" height="1" />
    <rect x="3" y="4" width="1" height="1" />
    <rect x="4" y="3" width="1" height="1" />
    <rect x="5" y="3" width="1" height="1" />
  </g>

  <!-- Legs Frame A (stride A) -->
  <g class="cat-legs legs-a">
    <!-- Near Front Leg (extended forward, body color) -->
    <g fill="var(--cat-color, #826DF6)">
      <rect x="16" y="11" width="2" height="3" />
      <rect x="17" y="14" width="2" height="1" />
      <!-- Near Back Leg (kicked back, body color) -->
      <rect x="5" y="11" width="2" height="3" />
      <rect x="4" y="14" width="2" height="1" />
    </g>
    <!-- Far Front Leg (deep shadow 0.5 opacity) -->
    <g fill="var(--cat-color, #826DF6)" opacity="0.5">
      <rect x="13" y="11" width="2" height="2" />
      <rect x="12" y="13" width="2" height="1" />
      <!-- Far Back Leg (reaching forward under belly) -->
      <rect x="9" y="11" width="2" height="2" />
      <rect x="10" y="13" width="2" height="1" />
    </g>
  </g>

  <!-- Legs Frame B (stride B) -->
  <g class="cat-legs legs-b">
    <!-- Near Front Leg (pushed back, body color) -->
    <g fill="var(--cat-color, #826DF6)">
      <rect x="13" y="11" width="2" height="3" />
      <rect x="12" y="14" width="2" height="1" />
      <!-- Near Back Leg (tucked forward under belly, body color) -->
      <rect x="8" y="11" width="2" height="3" />
      <rect x="9" y="14" width="2" height="1" />
    </g>
    <!-- Far Front Leg (reaching forward, deep shadow) -->
    <g fill="var(--cat-color, #826DF6)" opacity="0.5">
      <rect x="17" y="11" width="2" height="2" />
      <rect x="18" y="13" width="2" height="1" />
      <!-- Far Back Leg (kicked back, deep shadow) -->
      <rect x="4" y="11" width="2" height="2" />
      <rect x="3" y="13" width="2" height="1" />
    </g>
  </g>
</svg>`;
}

/**
 * Generates markup for the 3-cat staggered squad (Rear kitten, Middle cat, Lead cat).
 * @returns {string} HTML markup containing the 3 cats in squad formation
 */
export function generateSquadMarkup() {
  const rearKitten = generateCatSvgMarkup({
    color: '#5B46D6',
    delay: '-0.18s',
    scale: 3,
    className: 'cat-rear',
  });

  const middleCat = generateCatSvgMarkup({
    color: '#A899FA',
    delay: '-0.09s',
    scale: 4,
    className: 'cat-middle',
  });

  const leadCat = generateCatSvgMarkup({
    color: '#826DF6',
    delay: '0s',
    scale: 4,
    className: 'cat-lead',
  });

  return `<div class="cat-squad">
  ${rearKitten}
  ${middleCat}
  ${leadCat}
</div>`;
}
