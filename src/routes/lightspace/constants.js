export const HEATMAP_REF = 1.2; // fixed reference scale (linear radiance) shared by all scenarios

export const EYE_HEIGHT = 1.65;

export const WAYPOINTS = {
  Living: { label: 'Living', pos: [-3.5, EYE_HEIGHT, 2.5], target: [-1, 1.3, -1] },
  'Kitchen & Dining': { label: 'Kitchen', pos: [2.2, EYE_HEIGHT, 2.6], target: [2.6, 1.1, -1.5] },
  'Master Bedroom': { label: 'Bedroom', pos: [3.5, 3.125 + EYE_HEIGHT, 2.2], target: [3.5, 3.125 + 1.2, -1.5] },
  Balcony: { label: 'Balcony', pos: [0, EYE_HEIGHT, 5.8], target: [0, 1.4, 0] },
};

export const MACRO = { pos: [11, 13, 13], target: [0, 0, 0] };

export const NAV_HINTS = {
  dollhouse: '<span class="hint-fine">Drag: 360° orbit · Scroll: dolly</span><span class="hint-coarse">1-finger: orbit · Pinch: dolly</span> · Ceiling cutaway active',
  click: '<span class="hint-fine">Click floor</span><span class="hint-coarse">Tap floor</span> to raycast &amp; glide · Drag: look',
  wasd: '<span class="hint-fine">WASD / Arrows: walk · Drag: look</span><span class="hint-coarse">Drag compass stick: walk · 1-finger: look</span>',
};
