/**
 * Embedded pixel-art sprite matrices and palette definitions for the Pixel-Art Cat Squad.
 * Zero external image dependencies — renders directly on HTML5 2D Canvas.
 */

export const SPRITE_DIMENSIONS = {
  width: 24,
  height: 16,
};

/**
 * 4-frame trot cycle for right-facing pixel cat (24 cols × 16 rows).
 * Rounded 3/4 head, two crisp white eyes, pointed ears with bright inner highlights,
 * S-curve tail with depth, and far-side legs rendered in deep-shadow shading (S).
 * Tokens:
 *  '.' : Transparent
 *  'B' : Primary coat (Body)
 *  'H' : Highlight (Ears, dorsal ridge, muzzle, near paw)
 *  'S' : Shadow (Belly, far-side legs, under-tail depth)
 *  'E' : Eye (Crisp white eyes in 3/4 perspective)
 *  'N' : Collar tag / neck accent
 */
export const CAT_FRAMES = [
  // Frame 0: Stride 1 — Diagonal extension (Near Fore forward, Far Hind forward)
  [
    '........................',
    '.................H...H..',
    '..HH............BH..BH..',
    '.HBBH..........BBH.BBH..',
    '..SBBH........BBBBBBBBB.',
    '...SBB.......BBBEBBEBH..',
    '....SB.......BBBBHHHHH..',
    '....SBBBBBBBBBBNNBBBB...',
    '.....BBBBBBBBBBBBBBBB...',
    '....SBBBBBBBBBBBBBBS....',
    '....BB..SS....SS..BB....',
    '...BB...SS....SS...BB...',
    '..BB....SS....SS....BB..',
    '.BB.....SS....SS.....BB.',
    'BB......SS....SS......BB',
    'BB............SS......BB',
  ],

  // Frame 1: Contact & Compression 1 — Ground impact & passing phase
  [
    '........................',
    '........................',
    '.................H...H..',
    '..HH............BH..BH..',
    '.HBBH..........BBH.BBH..',
    '..SBBH........BBBEBBEBH.',
    '...SBB.......BBBBHHHHH..',
    '....SBBBBBBBBBBNNBBBB...',
    '.....BBBBBBBBBBBBBBBB...',
    '....SBBBBBBBBBBBBBBS....',
    '.....BB..SS...SS..BB....',
    '.....BB..SS...SS..BB....',
    '.....BB..SS...SS..BB....',
    '....BB...SS...SS...BB...',
    '...BB....SS...SS...BB...',
    '...BB....SS...SS...BB...',
  ],

  // Frame 2: Stride 2 — Opposite diagonal extension (Far Fore forward, Near Hind forward)
  [
    '........................',
    '.HH..............H...H..',
    'HBBH............BH..BH..',
    '.SBBH..........BBH.BBH..',
    '..SBB.........BBBBBBBBB.',
    '...SB........BBBEBBEBH..',
    '....SB.......BBBBHHHHH..',
    '....SBBBBBBBBBBNNBBBB...',
    '.....BBBBBBBBBBBBBBBB...',
    '....SBBBBBBBBBBBBBBS....',
    '....SS..BB....BB..SS....',
    '...SS...BB....BB...SS...',
    '..SS....BB....BB....SS..',
    '.SS.....BB....BB.....SS.',
    'SS......BB....BB......SS',
    'SS......BB............SS',
  ],

  // Frame 3: Contact & Compression 2 — Ground impact & passing phase
  [
    '........................',
    '........................',
    '.................H...H..',
    '...HH...........BH..BH..',
    '..HBBH.........BBH.BBH..',
    '...SBBH.......BBBEBBEBH.',
    '....SBB......BBBBHHHHH..',
    '....SBBBBBBBBBBNNBBBB...',
    '.....BBBBBBBBBBBBBBBB...',
    '....SBBBBBBBBBBBBBBS....',
    '.....SS..BB...BB..SS....',
    '.....SS..BB...BB..SS....',
    '.....SS..BB...BB..SS....',
    '....SS...BB...BB...SS...',
    '...SS....BB...BB...SS...',
    '...SS....BB...BB...SS...',
  ],
];

/**
 * Squad member palettes, scales, and phase offsets according to spec.
 * All squad cats feature crisp white eyes (#FFFFFF) and deep-shadow far-leg shading.
 */
export const CAT_PALETTES = {
  // Lead Cat (Right, 4x scale, Electric Violet)
  lead: {
    name: 'Lead Cat',
    scale: 4,
    phase: 0.0,
    colors: {
      B: '#826DF6',
      H: '#C4B5FD',
      S: '#4E3ABA',
      E: '#FFFFFF',
      N: '#6FD3FF',
    },
  },

  // Middle Cat (Center, 4x scale, Soft Periwinkle)
  middle: {
    name: 'Middle Cat',
    scale: 4,
    phase: 1.3,
    colors: {
      B: '#A899FA',
      H: '#DDD6FE',
      S: '#6D58E0',
      E: '#FFFFFF',
      N: '#826DF6',
    },
  },

  // Rear Kitten (Left, 3x scale, Deep Violet)
  rear: {
    name: 'Rear Kitten',
    scale: 3,
    phase: 2.6,
    colors: {
      B: '#5B46D6',
      H: '#826DF6',
      S: '#38289C',
      E: '#FFFFFF',
      N: '#A899FA',
    },
  },
};

const VALID_TOKENS = new Set(['.', 'B', 'H', 'S', 'E', 'N']);
const REQUIRED_COLOR_TOKENS = ['B', 'H', 'S', 'E', 'N'];

/**
 * Validates array of sprite frames against dimensions and valid tokens.
 * @param {string[][]} frames
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateSpriteFrames(frames) {
  if (!Array.isArray(frames) || frames.length === 0) {
    return { valid: false, error: 'Frames must be a non-empty array' };
  }

  for (let fIdx = 0; fIdx < frames.length; fIdx++) {
    const frame = frames[fIdx];
    if (!Array.isArray(frame) || frame.length !== SPRITE_DIMENSIONS.height) {
      return {
        valid: false,
        error: `Frame ${fIdx} height must be ${SPRITE_DIMENSIONS.height}, got ${frame?.length}`,
      };
    }

    for (let rIdx = 0; rIdx < frame.length; rIdx++) {
      const row = frame[rIdx];
      if (typeof row !== 'string' || row.length !== SPRITE_DIMENSIONS.width) {
        return {
          valid: false,
          error: `Frame ${fIdx} row ${rIdx} width must be ${SPRITE_DIMENSIONS.width}, got ${row?.length}`,
        };
      }

      for (let cIdx = 0; cIdx < row.length; cIdx++) {
        const token = row[cIdx];
        if (!VALID_TOKENS.has(token)) {
          return {
            valid: false,
            error: `Frame ${fIdx} row ${rIdx} col ${cIdx} has invalid token "${token}"`,
          };
        }
      }
    }
  }

  return { valid: true };
}

/**
 * Validates that all required color tokens exist and are valid hex colors.
 * @param {Record<string, string>} colors
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePalette(colors) {
  if (!colors || typeof colors !== 'object') {
    return { valid: false, error: 'Palette colors must be an object' };
  }

  const hexRegex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  for (const token of REQUIRED_COLOR_TOKENS) {
    if (!colors[token]) {
      return { valid: false, error: `Missing color for required token "${token}"` };
    }
    if (!hexRegex.test(colors[token])) {
      return { valid: false, error: `Token "${token}" has invalid hex color "${colors[token]}"` };
    }
  }

  return { valid: true };
}
