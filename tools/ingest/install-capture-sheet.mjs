// Install frames chosen from the capture contact sheets, one pass at a time.
// Usage: node tools/ingest/install-capture-sheet.mjs --keep=slug1,slug2 [--dry]
//
// A kept frame moves from docs/review/candidates-capture into public/shots and
// the drawn card it replaces moves to public/shots/.old. The row becomes
// `recaptured` with the reason `capture-sheet`. Nothing else is touched: no bulk
// re-apply, no other status, no title, tag or licence.
import fs from 'node:fs';
import path from 'node:path';

const DRY = process.argv.includes('--dry');
const arg = process.argv.find((a) => a.startsWith('--keep='));
const keep = (arg?.slice('--keep='.length) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const CANDIDATES = 'docs/review/candidates-capture';
const SHOTS = 'public/shots';
const OLD = path.join(SHOTS, '.old');

const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const rowBy = new Map(screens.map((row) => [row.slug, row]));

let installed = 0;
for (const slug of keep) {
  const source = path.join(CANDIDATES, `${slug}.webp`);
  if (!fs.existsSync(source)) {
    console.log('missing candidate', slug);
    continue;
  }
  const row = rowBy.get(slug);
  if (!row) {
    console.log('no row', slug);
    continue;
  }
  // Never trade a card that is already a real shot for another candidate: the
  // pass writes a fresh candidate file for a game it has seen before.
  if (row.status === 'recaptured' && row.reason === 'capture-sheet') {
    console.log('already installed', slug);
    continue;
  }
  if (!DRY) {
    fs.mkdirSync(OLD, { recursive: true });
    const live = path.join(SHOTS, `${slug}.webp`);
    if (fs.existsSync(live)) fs.renameSync(live, path.join(OLD, `${slug}.webp`));
    fs.renameSync(source, live);
    row.status = 'recaptured';
    row.reason = 'capture-sheet';
  }
  installed += 1;
}

if (!DRY) fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
const counts = {};
for (const row of screens) counts[row.status] = (counts[row.status] ?? 0) + 1;
console.log('installed', installed, counts);
