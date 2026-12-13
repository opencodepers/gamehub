/**
 * The drawn card tile, for games whose page never gives us a play field.
 *
 * Every tile is seeded from the slug, so it never changes for a game and two
 * games next to each other rarely look the same. The palette stays low and
 * quiet: a soft two-tone gradient and one large geometric mark at about seven
 * percent white, so the card reads as designed, not as a missing picture.
 *
 * tools/ingest/drawn-sheet.mjs repeats the hash and the three marks to build the
 * review sheet. Keep the numbers here and there in step.
 */

export type Mark = 'rings' | 'grid' | 'arcs';

export interface DrawnLook {
  hue: number;
  mark: Mark;
  /** Gradient stop colours, dark and a little coloured. */
  from: string;
  to: string;
}

/** FNV-1a, 32 bit: small, stable, and good enough for a hue. */
function hash(slug: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    value ^= slug.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

export function drawnLook(slug: string): DrawnLook {
  const seed = hash(slug);
  const hue = seed % 360;
  const marks: Mark[] = ['rings', 'grid', 'arcs'];
  return {
    hue,
    mark: marks[(seed >>> 9) % marks.length],
    from: `hsl(${hue} 22% 17%)`,
    to: `hsl(${(hue + 34) % 360} 26% 9%)`,
  };
}

/**
 * One mark, drawn in a 236 x 133 box so it scales with the card. All geometry
 * is fixed; only the hue and the chosen shape change.
 */
export function marksvg(mark: Mark): string {
  if (mark === 'rings') {
    const rings = [26, 44, 62, 80, 98, 116];
    return rings
      .map((r) => `<circle cx="168" cy="62" r="${r}" fill="none" stroke="currentColor" stroke-width="1.25" />`)
      .join('');
  }
  if (mark === 'grid') {
    const lines: string[] = [];
    for (let x = 20; x <= 236; x += 24) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="133" />`);
    for (let y = 12; y <= 133; y += 24) lines.push(`<line x1="0" y1="${y}" x2="236" y2="${y}" />`);
    return `<g stroke="currentColor" stroke-width="1">${lines.join('')}</g>`;
  }
  return `
    <g fill="none" stroke="currentColor" stroke-width="1.25">
      <path d="M-10 133 A 120 120 0 0 1 110 13" />
      <path d="M18 133 A 90 90 0 0 1 108 43" />
      <path d="M46 133 A 60 60 0 0 1 106 73" />
      <path d="M74 133 A 32 32 0 0 1 106 101" />
      <path d="M236 20 A 150 150 0 0 1 96 133" opacity="0.6" />
    </g>`;
}
