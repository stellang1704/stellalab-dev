/**
 * Embedded pixel-art sprite matrices and palette definitions for the Pixel-Art Cat Squad.
 * Zero external image dependencies — renders directly on HTML5 2D Canvas.
 */

export const SPRITE_DIMENSIONS = {
  width: 20,
  height: 12,
};

/**
 * 4-frame gallop cycle for right-facing pixel cat (20 cols × 12 rows).
 * Tokens:
 *  '.' : Transparent
 *  'B' : Primary coat (Body)
 *  'H' : Highlight (Ears, dorsal ridge, muzzle)
 *  'S' : Shadow (Belly, underlegs, depth)
 *  'E' : Eye
 *  'N' : Collar tag / neck accent
 */
export const CAT_FRAMES = [
  // Frame 0: Full Extension / Reach Forward
  [
    '....................',
    '...............H.H..',
    '..............BH.BH.',
    '..HH..........BBBBB.',
    '.HBBHHHHHHHHHHBBEBB.',
    '..BBBBBBBBBBBBBBNNB.',
    '....SBBBBBBBBBBBSS..',
    '...SS.SSSS.SS.BB....',
    '..SS...SS...BB.BB...',
    '.SS..........BB.BB..',
    '..............SS.SS.',
    '....................',
  ],

  // Frame 1: Ground Contact / Compression
  [
    '....................',
    '....................',
    '...............H.H..',
    '..............BH.BH.',
    '.HH...........BBBBB.',
    '..HBBHHHHHHHHHBBEBB.',
    '...BBBBBBBBBBBBNNB..',
    '....SBBBBBBBBBBSS...',
    '...SS.SSSS.SS.BB....',
    '..SS...SS...BBBB....',
    '.............SS.SS..',
    '....................',
  ],

  // Frame 2: Gathered / In-Air Flight Leap
  [
    '....................',
    '..............H.H...',
    '.............BH.BH..',
    '..HH.........BBBBB..',
    '.HBBHHHHHHHHHBBEBB..',
    '..BBBBBBBBBBBBNNB...',
    '...SBBBBBBBBBBSS....',
    '....SSSS..SSSS......',
    '.....SS....SS.......',
    '....SS....SS........',
    '....................',
    '....................',
  ],

  // Frame 3: Rear Push-Off / Propulsion Drive
  [
    '....................',
    '...............H.H..',
    '..............BH.BH.',
    '..HH..........BBBBB.',
    '.HBBHHHHHHHHHHBBEBB.',
    '..BBBBBBBBBBBBBBNNB.',
    '....SBBBBBBBBBBBSS..',
    '...SS.SSSS....BB....',
    '..SS...SS......BB...',
    '.SS.............SS..',
    'SS..................',
    '....................',
  ],
];

/**
 * Squad member palettes, scales, and phase offsets according to spec.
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
      E: '#F4F4F6',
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
      E: '#141416',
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
      E: '#6FD3FF',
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
