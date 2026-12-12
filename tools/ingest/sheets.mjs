// Build contact sheets of candidate shots so a reviewer can judge many at once.
// node tools/ingest/sheets.mjs <status> [perSheet]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const REPO = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));
const status = process.argv[2] || 'shot';
const perSheet = Number(process.argv[3] || 9);
const slugs = Object.keys(done).filter((k) => done[k] === status);

const COLS = 3;
const TW = 620;
const TH = 349;
const index = [];

for (let s = 0; s * perSheet < slugs.length; s += 1) {
  const group = slugs.slice(s * perSheet, (s + 1) * perSheet);
  const rows = Math.ceil(group.length / COLS);
  const tiles = [];
  for (const [i, slug] of group.entries()) {
    const file = path.join(REPO, 'public/shots', `${slug}.webp`);
    if (!fs.existsSync(file)) continue;
    const buf = await sharp(file).resize(TW, TH, { fit: 'cover' }).png().toBuffer();
    const label = Buffer.from(
      `<svg width="${TW}" height="46"><rect width="${TW}" height="46" fill="#111"/><text x="8" y="32" font-family="sans-serif" font-size="26" fill="#fff">${index.length + 1}. ${slug}</text></svg>`,
    );
    const tile = await sharp({ create: { width: TW, height: TH + 46, channels: 3, background: '#111' } })
      .composite([{ input: buf, top: 46, left: 0 }, { input: label, top: 0, left: 0 }])
      .png()
      .toBuffer();
    index.push(slug);
    tiles.push({ input: tile, top: Math.floor(i / COLS) * (TH + 46), left: (i % COLS) * TW });
  }
  const sheet = await sharp({ create: { width: COLS * TW, height: rows * (TH + 46), channels: 3, background: '#111' } })
    .composite(tiles)
    .jpeg({ quality: 78 })
    .toFile(path.join(OUT, `sheet-${status}-${s + 1}.jpg`));
  fs.writeFileSync(path.join(OUT, `sheet-${status}-${s + 1}.json`), `${JSON.stringify(group, null, 0)}\n`);
  console.log(`sheet ${s + 1}: ${group.join(' ')}`);
}
console.log('items', index.length);
