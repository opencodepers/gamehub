/**
 * The designed cover, for games whose page never gives us a play field.
 *
 * The cover is a small poster, not a missing picture: a calm two-tone gradient
 * chosen from the game's genre, a motif chosen from its tags, then the genre in
 * small caps and the name in the Meridian type. Nothing on it says the
 * screenshot is missing, and it carries the same words the real cards carry
 * below.
 */

export interface CoverLook {
  /** Gradient stop colours, dark and a little coloured. */
  from: string;
  to: string;
}

/** One calm pair per genre: [hue, saturation, lightness] for each stop. */
const GENRE_COLOURS: Record<string, [[number, number, number], [number, number, number]]> = {
  Puzzle: [
    [218, 30, 32],
    [232, 34, 17],
  ],
  Action: [
    [16, 34, 32],
    [6, 30, 16],
  ],
  Simulation: [
    [176, 26, 29],
    [190, 30, 15],
  ],
  Strategy: [
    [84, 22, 29],
    [96, 24, 14],
  ],
  'Board & Cards': [
    [320, 24, 31],
    [336, 26, 16],
  ],
  Platformer: [
    [38, 34, 33],
    [24, 28, 16],
  ],
  Idle: [
    [258, 22, 31],
    [268, 26, 15],
  ],
  RPG: [
    [150, 24, 28],
    [160, 28, 14],
  ],
};

const NEUTRAL: [[number, number, number], [number, number, number]] = [
  [216, 18, 29],
  [226, 20, 15],
];

export type Motif = 'orbit' | 'blocks' | 'crosshair' | 'steps' | 'lanes' | 'bars' | 'arches' | 'chequer' | 'grid';

/** FNV-1a, 32 bit: small, stable, and good enough for a hue. */
function hash(slug: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    value ^= slug.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

/** The genre picks the pair; the slug only moves the hue by a few degrees. */
export function coverLook(genre: string, slug: string): CoverLook {
  const [first, second] = GENRE_COLOURS[genre] ?? NEUTRAL;
  const shift = (hash(slug) % 7) - 3;
  const stop = ([h, s, l]: [number, number, number]) => `hsl(${(h + shift + 360) % 360} ${s}% ${l}%)`;
  return { from: stop(first), to: stop(second) };
}

/** Tags that carry a picture with them, most specific first. */
const MOTIF_TAGS: [Motif, string[]][] = [
  ['orbit', ['space', 'space-station', 'spaceship', 'orbit', 'sci-fi', 'science-fiction']],
  ['crosshair', ['shooter', 'fps', 'shmup', 'bullet-hell', 'bullet hell', 'waves', 'arena', 'twin-stick']],
  ['steps', ['platformer', 'jumping', 'jump', 'runner', 'climbing', 'levels']],
  ['lanes', ['racing', 'driving', 'rally', 'kart', 'cars', 'speed']],
  ['bars', ['music', 'rhythm', 'audio', 'sound', 'synthwave']],
  ['arches', ['horror', 'dungeon', 'roguelike', 'roguelite', 'catacombs', 'cave', 'dark']],
  ['chequer', ['board', 'cards', 'card-game', 'chess', 'dice', 'turn-based', 'strategy']],
  ['blocks', ['puzzle', 'logic', 'maze', 'grid', 'tiles', 'match', 'blocks']],
];

/** A motif for a game's tags, then for its genre, then a plain grid. */
export function motifFor(tags: string[], genre: string): Motif {
  const lower = tags.map((tag) => tag.toLowerCase());
  for (const [motif, names] of MOTIF_TAGS) {
    if (lower.some((tag) => names.includes(tag))) return motif;
  }
  switch (genre) {
    case 'Puzzle':
      return 'blocks';
    case 'Action':
      return 'crosshair';
    case 'Platformer':
      return 'steps';
    case 'Strategy':
    case 'Board & Cards':
      return 'chequer';
    case 'RPG':
      return 'arches';
    case 'Simulation':
      return 'lanes';
    default:
      return 'grid';
  }
}

/**
 * One motif, drawn in a 236 x 133 box so it scales with the card. All geometry
 * is fixed; only the shape changes.
 */
export function motifSvg(motif: Motif): string {
  if (motif === 'orbit') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <circle cx="118" cy="66" r="26" />
        <ellipse cx="118" cy="66" rx="80" ry="34" />
        <ellipse cx="118" cy="66" rx="80" ry="34" transform="rotate(-26 118 66)" opacity="0.7" />
      </g>
      <g fill="currentColor">
        <circle cx="196" cy="49" r="2.6" />
        <circle cx="52" cy="86" r="1.8" />
        <circle cx="86" cy="24" r="1.4" />
      </g>`;
  }
  if (motif === 'blocks') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <rect x="86" y="34" width="64" height="64" rx="6" />
        <rect x="70" y="18" width="96" height="96" rx="8" opacity="0.45" />
        <rect x="102" y="50" width="32" height="32" rx="3" opacity="0.85" />
      </g>`;
  }
  if (motif === 'crosshair') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <circle cx="118" cy="66" r="34" />
        <circle cx="118" cy="66" r="11" />
        <line x1="118" y1="8" x2="118" y2="26" />
        <line x1="118" y1="106" x2="118" y2="124" />
        <line x1="60" y1="66" x2="78" y2="66" />
        <line x1="158" y1="66" x2="176" y2="66" />
      </g>`;
  }
  if (motif === 'steps') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <path d="M20 104h36V82h36V60h36V38h36" />
        <path d="M20 122h36v-8h36v-8h36v-8h36" opacity="0.4" />
      </g>`;
  }
  if (motif === 'lanes') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <path d="M118 133 92 22" />
        <path d="M118 133 144 22" />
        <path d="M118 133 118 16" opacity="0.5" />
        <line x1="28" y1="58" x2="208" y2="58" opacity="0.35" />
        <line x1="48" y1="34" x2="188" y2="34" opacity="0.2" />
      </g>`;
  }
  if (motif === 'bars') {
    const heights = [16, 34, 52, 70, 52, 34, 22, 12];
    const bars = heights
      .map((h, i) => `<line x1="${70 + i * 14}" y1="${66 - h / 2}" x2="${70 + i * 14}" y2="${66 + h / 2}" />`)
      .join('');
    return `<g stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity="0.9">${bars}</g>`;
  }
  if (motif === 'arches') {
    return `
      <g fill="none" stroke="currentColor" stroke-width="1.1">
        <path d="M74 133V70a44 44 0 0 1 88 0v63" />
        <path d="M94 133V74a24 24 0 0 1 48 0v59" opacity="0.55" />
        <path d="M118 133v-38" opacity="0.35" />
      </g>`;
  }
  if (motif === 'chequer') {
    const cells: string[] = [];
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        if ((row + col) % 2 === 0) {
          cells.push(`<rect x="${46 + col * 24}" y="${22 + row * 24}" width="24" height="24" />`);
        }
      }
    }
    return `<g fill="currentColor" opacity="0.5">${cells.join('')}</g>`;
  }
  const lines: string[] = [];
  for (let x = 20; x <= 236; x += 24) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="133" />`);
  for (let y = 12; y <= 133; y += 24) lines.push(`<line x1="0" y1="${y}" x2="236" y2="${y}" />`);
  return `<g stroke="currentColor" stroke-width="1" opacity="0.8">${lines.join('')}</g>`;
}
