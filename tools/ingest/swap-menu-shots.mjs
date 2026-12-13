// Replace a menu card image with the staged frame, or keep the old one.
// Usage:
//   node tools/ingest/swap-menu-shots.mjs --keep=slug1,slug2     these looked like play fields
//   node tools/ingest/swap-menu-shots.mjs --keep=... --dry
//
// The staged frame lives in public/shots/.staging/<slug>.webp. On a swap the old
// image moves to public/shots/.old/<slug>.webp first, so a failure halfway
// leaves a readable card behind. Every game that is not swapped is marked
// `menuOnly` in data/screens.json for a later pass.
import fs from 'node:fs';
import path from 'node:path';

const SHOTS = 'public/shots';
const STAGING = path.join(SHOTS, '.staging');
const OLD = path.join(SHOTS, '.old');
const SCREENS = 'data/screens.json';
const DRY = process.argv.includes('--dry');
const keepArg = process.argv.find((a) => a.startsWith('--keep='));
const keep = new Set((keepArg?.slice('--keep='.length) ?? '').split(',').map((s) => s.trim()).filter(Boolean));

const state = JSON.parse(fs.readFileSync('tools/ingest/out/menu-recapture.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync(SCREENS, 'utf8'));
const byslug = new Map(screens.map((row) => [row.slug, row]));

let swapped = 0;
let kept = 0;
let missing = 0;
const swappedSlugs = [];

for (const [slug, entry] of Object.entries(state)) {
  const staged = path.join(STAGING, `${slug}.webp`);
  const live = path.join(SHOTS, `${slug}.webp`);
  const row = byslug.get(slug);
  if (keep.has(slug) && fs.existsSync(staged)) {
    if (!DRY) {
      fs.mkdirSync(OLD, { recursive: true });
      if (fs.existsSync(live)) fs.renameSync(live, path.join(OLD, `${slug}.webp`));
      fs.renameSync(staged, live);
    }
    if (row) {
      row.status = 'recaptured';
      row.reason = 'play field after the menu pass';
    }
    swapped += 1;
    swappedSlugs.push(slug);
    continue;
  }
  if (!row) { missing += 1; continue; }
  if (!DRY && fs.existsSync(staged)) fs.unlinkSync(staged);
  row.status = 'menu';
  row.reason = 'menuOnly';
  kept += 1;
}

if (!DRY) fs.writeFileSync(SCREENS, `${JSON.stringify(screens, null, 2)}\n`);
console.log(`swapped ${swapped}, kept as menuOnly ${kept}, rows not found ${missing}`);
if (swappedSlugs.length) console.log(`swapped: ${swappedSlugs.join(', ')}`);
