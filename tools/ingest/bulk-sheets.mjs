// Contact sheets for a bulk capture, so one look covers many games.
//
// Usage: node tools/ingest/bulk-sheets.mjs [perSheet=30] [--large]
//
// The default sheet is compact: five pictures across, so one look covers
// thirty games. --large gives three across and a bigger picture.
//
// Reads every `keep` in tools/ingest/out/bulk-cache.json, lays the shots out
// three to a row with the slug above each one, and writes
// tools/ingest/out/bulk-sheets/sheet-<n>.jpg plus a matching JSON list. A
// reviewer opens the sheets, keeps the games whose picture shows the game, and
// writes the slugs to a file that `bulk.mjs add --only=` reads.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT = 'tools/ingest/out/bulk-sheets';
const SHOTS = 'public/shots';
const CACHE = 'tools/ingest/out/bulk-cache.json';
const large = process.argv.includes('--large');
const perSheet = Number(process.argv[2] ?? 30);

const cache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
const rows = Object.values(cache.repos)
  .filter((row) => row.capture?.status === 'keep')
  .filter((row) => fs.existsSync(path.join(SHOTS, `${row.capture.slug}.webp`)))
  .sort((a, b) => b.stars - a.stars);

fs.mkdirSync(OUT, { recursive: true });
const COLS = large ? 3 : 5;
const TW = large ? 620 : 380;
const TH = large ? 349 : 214;
let done = 0;

for (let start = 0; start < rows.length; start += perSheet) {
  const group = rows.slice(start, start + perSheet);
  const tiles = [];
  const labels = [];
  for (const [index, row] of group.entries()) {
    const slug = row.capture.slug;
    labels.push(slug);
    const picture = await sharp(path.join(SHOTS, `${slug}.webp`)).resize(TW, TH, { fit: 'cover' }).png().toBuffer();
    const label = Buffer.from(
      `<svg width="${TW}" height="46"><rect width="${TW}" height="46" fill="#111"/>` +
        `<text x="8" y="32" font-family="monospace" font-size="24" fill="#fff">${start + index + 1}. ${slug.slice(0, 44)}</text></svg>`,
    );
    const tile = await sharp({ create: { width: TW, height: TH + 46, channels: 3, background: '#111' } })
      .composite([{ input: picture, top: 46, left: 0 }, { input: label, top: 0, left: 0 }])
      .png()
      .toBuffer();
    tiles.push({ input: tile, top: Math.floor(index / COLS) * (TH + 46), left: (index % COLS) * TW });
    done += 1;
  }
  const sheetRows = Math.ceil(group.length / COLS);
  const name = `sheet-${Math.floor(start / perSheet) + 1}`;
  await sharp({
    create: { width: COLS * TW, height: sheetRows * (TH + 46), channels: 3, background: '#111' },
  })
    .composite(tiles)
    .jpeg({ quality: 78 })
    .toFile(path.join(OUT, `${name}.jpg`));
  fs.writeFileSync(path.join(OUT, `${name}.json`), `${JSON.stringify(labels, null, 1)}\n`);
  console.log(`${name}: ${labels.join(' ')}`);
}
console.log(`${done} pictures in ${Math.ceil(rows.length / perSheet)} sheets`);
