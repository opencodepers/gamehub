// Write the placeholder pass into data/screens.json.
// Usage: node tools/ingest/apply-placeholders-pass.mjs --replaced=slug1,slug2
//          [--mark=tried2] [--state=placeholder-pass.json] [--not-games=slug1,slug2] [--dry]
//
// A slug in --replaced takes the staged frame: the drawn card moves to
// public/shots/.old, the new frame takes its place, and the row becomes
// `recaptured`. Every other game the pass tried keeps its drawn card and gets
// the reason `tried1: ...`, so the next batch skips it.
import fs from 'node:fs';
import path from 'node:path';

const DRY = process.argv.includes('--dry');
const arg = process.argv.find((a) => a.startsWith('--replaced='));
const replaced = new Set((arg?.slice('--replaced='.length) ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const mark = (process.argv.find((a) => a.startsWith('--mark=')) ?? '--mark=tried1').split('=')[1];
const stateName = (process.argv.find((a) => a.startsWith('--state=')) ?? '--state=placeholder-pass.json').split('=')[1];
const notGames = new Set(
  (process.argv.find((a) => a.startsWith('--not-games='))?.slice('--not-games='.length) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);
const SHOTS = 'public/shots';
const STAGING = path.join(SHOTS, '.staging');
const OLD = path.join(SHOTS, '.old');
const state = JSON.parse(fs.readFileSync(`tools/ingest/out/${stateName}`, 'utf8'));
// Pages that are not games at all. Kept out of the catalogue for now; the list
// is for a later decision.
if (notGames.size) {
  const file = 'tools/ingest/out/not-games.json';
  const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const byslug2 = new Map(games.map((g) => [g.slug, g]));
  const seen = new Set(known.map((row) => row.slug));
  for (const slug of notGames) {
    if (seen.has(slug)) continue;
    const game = byslug2.get(slug);
    known.push({ slug, title: game?.title ?? slug, playUrl: game?.playUrl ?? '', why: 'no game on the page', noted: new Date().toISOString().slice(0, 10) });
  }
  if (!DRY) fs.writeFileSync(file, `${JSON.stringify(known, null, 1)}\n`);
}
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const byslug = new Map(screens.map((row) => [row.slug, row]));

let swapped = 0;
let tried = 0;
for (const [slug, entry] of Object.entries(state)) {
  const row = byslug.get(slug);
  if (!row) continue;
  const staged = path.join(STAGING, `${slug}.webp`);
  if (replaced.has(slug) && fs.existsSync(staged)) {
    if (!DRY) {
      fs.mkdirSync(OLD, { recursive: true });
      const live = path.join(SHOTS, `${slug}.webp`);
      if (fs.existsSync(live)) fs.renameSync(live, path.join(OLD, `${slug}.webp`));
      fs.renameSync(staged, live);
    }
    row.status = 'recaptured';
    row.reason = 'play field after the placeholder pass';
    swapped += 1;
    continue;
  }
  if (!DRY && fs.existsSync(staged)) fs.unlinkSync(staged);
  row.status = 'placeholder';
  row.reason = `${mark}: kept the drawn card (${entry.reason ?? entry.status})`;
  tried += 1;
}

if (!DRY) fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
console.log(`replaced ${swapped}, kept the drawn card ${tried}`);
