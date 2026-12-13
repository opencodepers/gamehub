// Write the card decisions into data/screens.json.
// Usage: node tools/ingest/apply-cards.mjs [--dry]
//
// A game keeps its old row unless a new card is now on disk. Cards are:
//   captured   -> status `recaptured`, a play field from the capture pass
//   og         -> status `recaptured`, the page's own og:image screenshot
//   placeholder-> status `placeholder`, a drawn card for a later pass
// Nothing is removed and no title, tag or licence is touched.
import fs from 'node:fs';
import path from 'node:path';

const DRY = process.argv.includes('--dry');
const SHOTS = 'public/shots';
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const state = fs.existsSync('tools/ingest/out/cards.json')
  ? JSON.parse(fs.readFileSync('tools/ingest/out/cards.json', 'utf8'))
  : {};
const byslug = new Map(screens.map((row) => [row.slug, row]));

// Reviewed by eye this pass: these staged frames show a play field.
const CAPTURED = new Set(['2021-a-space-opera', '404-orbiting-asteroids', '9-lives']);

const counts = { captured: 0, og: 0, placeholder: 0, untouched: 0 };

for (const game of games) {
  const row = byslug.get(game.slug);
  if (!row) continue;
  if (CAPTURED.has(game.slug) && fs.existsSync(path.join(SHOTS, `${game.slug}.webp`))) {
    row.status = 'recaptured';
    row.reason = 'play field after the capture pass';
    counts.captured += 1;
    continue;
  }
  const entry = state[game.slug];
  if (!entry || !fs.existsSync(path.join(SHOTS, `${game.slug}.webp`))) {
    counts.untouched += 1;
    continue;
  }
  if (entry.status === 'og') {
    row.status = 'recaptured';
    row.reason = 'og:image from the game page';
    counts.og += 1;
  } else if (entry.status === 'placeholder') {
    row.status = 'placeholder';
    row.reason = 'no usable frame';
    counts.placeholder += 1;
  } else {
    counts.untouched += 1;
  }
}

if (!DRY) fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
console.log(counts);
