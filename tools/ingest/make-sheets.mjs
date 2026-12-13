// Contact sheets for images that need an eye.
// Usage:
//   node tools/ingest/make-sheets.mjs --source=candidates   (docs/review/candidates/*.png)
//   node tools/ingest/make-sheets.mjs --source=cards        (public/shots, one slug list)
//
// Twelve tiles per sheet, each labelled with the slug, written to
// docs/review/<name>-sheet-N.webp. For review only: nothing here is published.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const source = (args.find((a) => a.startsWith('--source=')) ?? '--source=candidates').split('=')[1];
const listArg = args.find((a) => a.startsWith('--slugs='));
const PER_SHEET = 12;
const COLS = 4;
const TILE_W = 320;
const TILE_H = 180;
const LABEL_H = 22;
const GAP = 8;
const OUT = 'docs/review';

let items; // { slug, file }
if (source === 'cards') {
  const slugs = (listArg?.slice('--slugs='.length) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  items = slugs.map((slug) => ({ slug, file: path.join('public/shots', `${slug}.webp`) })).filter((row) => fs.existsSync(row.file));
} else if (source === 'dir') {
  const dir = (args.find((a) => a.startsWith('--dir=')) ?? '--dir=docs/review/candidates-capture').split('=')[1];
  const only = new Set((listArg?.slice('--slugs='.length) ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  items = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.webp'))
    .sort()
    .map((file) => ({ slug: file.replace('.webp', ''), file: path.join(dir, file) }))
    .filter((row) => only.size === 0 || only.has(row.slug));
} else if (source === 'capture') {
  const dir = 'docs/review/candidates-capture';
  items = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.webp'))
    .sort()
    .map((file) => ({ slug: file.replace('.webp', ''), file: path.join(dir, file) }));
} else {
  const candidates = JSON.parse(fs.readFileSync('tools/ingest/out/readme-candidates.json', 'utf8'));
  items = Object.keys(candidates)
    .sort()
    .map((slug) => ({ slug, file: path.join('docs/review/candidates', `${slug}.png`) }))
    .filter((row) => fs.existsSync(row.file));
}

fs.mkdirSync(OUT, { recursive: true });
const index = [];
let sheetNo = 0;
for (let start = 0; start < items.length; start += PER_SHEET) {
  const group = items.slice(start, start + PER_SHEET);
  sheetNo += 1;
  const rows = Math.ceil(group.length / COLS);
  const width = COLS * TILE_W + (COLS + 1) * GAP;
  const height = rows * (TILE_H + LABEL_H) + (rows + 1) * GAP;
  const composites = [];
  const labels = [];
  for (let i = 0; i < group.length; i += 1) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const x = GAP + col * (TILE_W + GAP);
    const y = GAP + row * (TILE_H + LABEL_H + GAP);
    const tile = await sharp(group[i].file).resize(TILE_W, TILE_H, { fit: 'cover' }).png().toBuffer();
    composites.push({ input: tile, left: x, top: y });
    const name = group[i].slug.length > 40 ? `${group[i].slug.slice(0, 39)}…` : group[i].slug;
    labels.push(
      `<rect x="${x}" y="${y + TILE_H}" width="${TILE_W}" height="${LABEL_H}" fill="#111418"/>` +
        `<text x="${x + 8}" y="${y + TILE_H + 15}" font-family="Inter" font-size="13" fill="#e8eaed">${name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`,
    );
  }
  const withTiles = await sharp({ create: { width, height, channels: 3, background: '#0b0d10' } })
    .composite(composites)
    .png()
    .toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${labels.join('')}</svg>`;
  const prefix = source === 'cards' ? 'cards' : source === 'capture' ? 'capture' : source === 'dir' ? 'new' : 'readme';
  const file = path.join(OUT, `${prefix}-sheet-${sheetNo}.webp`);
  await sharp(withTiles).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).webp({ quality: 82 }).toFile(file);
  index.push({ sheet: file, slugs: group.map((g) => g.slug) });
}

const prefixOut = source === 'cards' ? 'cards' : source === 'capture' ? 'capture' : source === 'dir' ? 'new' : 'readme';
fs.writeFileSync(path.join(OUT, `${prefixOut}-sheets.json`), `${JSON.stringify(index, null, 1)}\n`);
console.log('sheets', index.length, 'tiles', items.length, 'source', source);
