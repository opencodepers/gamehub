// Review sheet for the drawn card tile, at the size a card has on the grid.
// Usage: FONTCONFIG_FILE=... node tools/ingest/drawn-sheet.mjs [--count=12]
// Writes docs/review/drawn-tiles.png. The hash and the three marks repeat
// src/lib/drawnTile.ts; keep them in step.
import fs from 'node:fs';
import sharp from 'sharp';

const COUNT = Number((process.argv.find((a) => a.startsWith('--count=')) ?? '--count=12').split('=')[1]);
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const drawn = new Set(screens.filter((r) => r.status === 'menu').map((r) => r.slug));
const picks = games.filter((g) => drawn.has(g.slug) && g.added === '2026-12-13').slice(0, COUNT);

function hash(slug) {
  let value = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    value ^= slug.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

function look(slug) {
  const seed = hash(slug);
  const hue = seed % 360;
  const marks = ['rings', 'grid', 'arcs'];
  return {
    hue,
    mark: marks[(seed >>> 9) % 3],
    from: `hsl(${hue} 22% 17%)`,
    to: `hsl(${(hue + 34) % 360} 26% 9%)`,
  };
}

function mark(mark, id) {
  if (mark === 'rings') {
    return [26, 44, 62, 80, 98, 116]
      .map((r) => `<circle cx="168" cy="62" r="${r}" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1.25" />`)
      .join('');
  }
  if (mark === 'grid') {
    const lines = [];
    for (let x = 20; x <= 236; x += 24) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="133" />`);
    for (let y = 12; y <= 133; y += 24) lines.push(`<line x1="0" y1="${y}" x2="236" y2="${y}" />`);
    return `<g stroke="#ffffff" stroke-opacity="0.09" stroke-width="1">${lines.join('')}</g>`;
  }
  return `<g fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1.25">
    <path d="M-10 133 A 120 120 0 0 1 110 13" />
    <path d="M18 133 A 90 90 0 0 1 108 43" />
    <path d="M46 133 A 60 60 0 0 1 106 73" />
    <path d="M74 133 A 32 32 0 0 1 106 101" />
    <path d="M236 20 A 150 150 0 0 1 96 133" opacity="0.6" />
  </g>`;
}

const CARD_W = 236;
const THUMB_H = 133;
const BODY_H = 56;
const GAP = 20;
const PAD = 28;
const COLS = 3;
const rows = Math.ceil(picks.length / COLS);
const W = PAD * 2 + COLS * CARD_W + (COLS - 1) * GAP;
const H = PAD * 2 + rows * (THUMB_H + BODY_H) + (rows - 1) * GAP + 26;

const cards = picks
  .map((game, index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const x = PAD + col * (CARD_W + GAP);
    const y = PAD + 26 + row * (THUMB_H + BODY_H + GAP);
    const l = look(game.slug);
    const id = index;
    return `<defs>
      <linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${l.from}" />
        <stop offset="1" stop-color="${l.to}" />
      </linearGradient>
      <linearGradient id="m${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.10" />
        <stop offset="1" stop-color="#ffffff" stop-opacity="0.05" />
      </linearGradient>
      <clipPath id="c${id}"><rect x="${x}" y="${y}" width="${CARD_W}" height="${THUMB_H}" rx="10" /></clipPath>
    </defs>
    <g>
      <rect x="${x}" y="${y}" width="${CARD_W}" height="${THUMB_H + BODY_H}" rx="10" fill="#141415" stroke="#232325" />
      <rect x="${x}" y="${y}" width="${CARD_W}" height="${THUMB_H}" fill="url(#g${id})" />
      <g clip-path="url(#c${id})"><g transform="translate(${x} ${y})">${mark(l.mark, id)}</g></g>
      <text x="${x + 12}" y="${y + THUMB_H - 12}" font-family="Inter" font-size="10" letter-spacing="0.8" fill="#ffffff" fill-opacity="0.34">NO SCREENSHOT</text>
      <text x="${x + 12}" y="${y + THUMB_H + 24}" font-family="Inter" font-size="14" font-weight="600" fill="#ECECEC">${game.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').slice(0, 26)}</text>
      <text x="${x + 12}" y="${y + THUMB_H + 42}" font-family="Inter" font-size="12" fill="#8A8A8F">${game.genre} · open source · browser</text>
    </g>`;
  })
  .join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#0B0B0C" />
  <text x="${PAD}" y="${PAD + 8}" font-family="Inter" font-size="12" letter-spacing="0.9" fill="#8A8A8F">DRAWN CARDS · ${picks.length} OF ${drawn.size}</text>
  ${cards}
</svg>`;

fs.mkdirSync('docs/review', { recursive: true });
await sharp(Buffer.from(svg)).png().toFile('docs/review/drawn-tiles.png');
console.log('wrote docs/review/drawn-tiles.png', W, 'x', H, 'cards', picks.length);
