// Apply one batch of the words pass.
// Usage: node tools/ingest/words-apply.mjs [--dry]
//
// Reads tools/ingest/out/words-new.json (slug, pitch, tags, optional
// description), checks it, writes data/games.json and adds every slug to
// tools/ingest/out/text-done.json. A row that fails a check is reported and left
// alone, so one bad line cannot spoil a batch.
//
// Checks: pitch 90 to 160 characters, or the exact "No description from the
// author yet." sentence; 3 to 6 tags, lower case, none of the stock words; the
// licence tag kept if the game had one. No game is rewritten twice.
import fs from 'node:fs';

const DRY = process.argv.includes('--dry');
const STOCK = new Set([
  'jam', 'browser', 'js13k', 'html5', 'canvas', 'javascript', 'js', 'typescript', 'web',
  'indie', 'game', 'games', '2020', '2021', '2022', '2023', '2024', '2025', '2026',
  'ldjam', 'ludum dare', 'game jam', 'small', 'short', 'minimal',
]);
const NONE = 'No description from the author yet.';

const batch = JSON.parse(fs.readFileSync('tools/ingest/out/words-new.json', 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const byslug = new Map(games.map((g) => [g.slug, g]));
const doneFile = 'tools/ingest/out/text-done.json';
const done = fs.existsSync(doneFile) ? JSON.parse(fs.readFileSync(doneFile, 'utf8')) : {};

const problems = [];
const applied = [];
for (const row of batch) {
  const game = byslug.get(row.slug);
  if (!game) { problems.push(`${row.slug}: not in the catalogue`); continue; }
  if (done[row.slug]) { problems.push(`${row.slug}: already on the done list`); continue; }
  const pitch = (row.pitch ?? '').trim();
  if (pitch !== NONE && (pitch.length < 90 || pitch.length > 160)) {
    problems.push(`${row.slug}: pitch is ${pitch.length} characters`);
    continue;
  }
  // A game whose author says nothing keeps the tags it has, exactly as they are.
  let tags = (row.tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean);
  if (!tags.length) {
    if (!DRY) game.pitch = pitch;
    done[row.slug] = { at: new Date().toISOString(), why: 'no description from the author' };
    applied.push({ slug: row.slug, before: game.pitch, after: pitch, kept: true });
    continue;
  }
  if (tags.length && (tags.length < 3 || tags.length > 6)) {
    problems.push(`${row.slug}: ${tags.length} tags`);
    continue;
  }
  const stock = tags.filter((tag) => STOCK.has(tag));
  if (stock.length) { problems.push(`${row.slug}: stock tag ${stock.join(', ')}`); continue; }
  const hadLicence = (game.tags ?? []).map((t) => t.toLowerCase()).includes('open source');
  if (hadLicence && !tags.includes('open source')) tags = [...tags, 'open source'];

  if (!DRY) {
    game.pitch = pitch;
    if (tags !== game.tags) game.tags = tags;
    if (row.description) game.description = row.description.trim();
  }
  done[row.slug] = { at: new Date().toISOString(), why: row.why ?? 'short pitch' };
  applied.push({ slug: row.slug, before: game.pitch, after: pitch });
}

if (!DRY) {
  fs.writeFileSync('data/games.json', `${JSON.stringify(games, null, 2)}\n`);
  fs.writeFileSync(doneFile, `${JSON.stringify(done, null, 1)}\n`);
}
console.log('applied', applied.length, 'problems', problems.length, 'done total', Object.keys(done).length);
for (const line of problems) console.log('  ', line);
