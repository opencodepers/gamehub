// A numbered contact sheet: 24 pictures on one page, the number and the title
// under each, and the same numbers in a log so a pick can be named in one look.
//
//   node tools/ingest/contact-sheet.mjs --out=.scratch/sheet --slugs=a,b,c
//   node tools/ingest/contact-sheet.mjs --out=.scratch/sheet --file=list.txt
//
// Needs a font: run with FONTCONFIG_FILE pointing at a config that lists one
// (see docs/REPO-MAP.md). Without it the numbers and titles draw as boxes.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const arg = (name, fallback) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const out = arg('out', '.scratch/sheet');
const file = arg('file', '');
const slugs = (file ? fs.readFileSync(file, 'utf8') : arg('slugs', ''))
  .split(/[\s,]+/)
  .filter(Boolean);

const PER_SHEET = 24;
const COLS = 6;
const TILE_W = 300;
const TILE_H = 169;
const LABEL_H = 34;
const PAD = 8;

const ascii = (text) =>
  String(text)
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const cache = JSON.parse(fs.readFileSync('tools/ingest/out/bulk-cache.json', 'utf8'));
const titles = new Map();
for (const game of games) titles.set(game.slug, game.title);
for (const row of Object.values(cache.repos)) {
  if (row.capture?.slug && row.title) titles.set(row.capture.slug, row.title);
}

const log = [];
let sheet = 0;
for (let start = 0; start < slugs.length; start += PER_SHEET) {
  const batch = slugs.slice(start, start + PER_SHEET);
  sheet += 1;
  const rows = Math.ceil(batch.length / COLS);
  const width = COLS * (TILE_W + PAD) + PAD;
  const height = rows * (TILE_H + LABEL_H + PAD) + PAD;
  const composites = [];

  for (let i = 0; i < batch.length; i += 1) {
    const slug = batch[i];
    const number = start + i + 1;
    const title = ascii(titles.get(slug) ?? slug).slice(0, 34);
    const x = PAD + (i % COLS) * (TILE_W + PAD);
    const y = PAD + Math.floor(i / COLS) * (TILE_H + LABEL_H + PAD);
    const picture = path.join('public/shots', `${slug}.webp`);
    log.push(`${number}. ${slug} — ${title}`);
    if (!fs.existsSync(picture)) continue;
    const tile = await sharp(picture)
      .resize(TILE_W, TILE_H, { fit: 'cover' })
      .toBuffer();
    composites.push({ input: tile, left: x, top: y });
    const label = `<svg width="${TILE_W}" height="${LABEL_H}"><text x="2" y="22" font-family="DejaVu Sans" font-size="16" fill="#e8e8e8">${number}. ${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`;
    composites.push({ input: Buffer.from(label), left: x, top: y + TILE_H });
  }

  const target = `${out}-${sheet}.jpg`;
  await sharp({
    create: { width, height, channels: 3, background: '#111111' },
  })
    .composite(composites)
    .jpeg({ quality: 82 })
    .toFile(target);
  console.log(`${target} ${batch.length}`);
}

fs.writeFileSync(`${out}.txt`, `${log.join('\n')}\n`);
console.log(`${out}.txt ${log.length} picks`);
