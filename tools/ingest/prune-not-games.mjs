// Remove pages that are not games from the catalogue.
// Usage: node tools/ingest/prune-not-games.mjs --slugs=a,b,c [--dry]
//        node tools/ingest/prune-not-games.mjs --reasons=file.json [--dry]
//
// With --reasons, the file holds one object per slug: `{ "slug": "x", "reason": "y" }`.
// With --slugs, one reason covers them all.
//
// Every slug is removed from data/games.json, data/screens.json and CREDITS.md,
// its card image moves to public/shots/.removed, and the removal is written to
// tools/ingest/out/removed.json with the date and the reason, so the act can be
// undone from one file. Nothing else is touched.
import fs from 'node:fs';

const DRY = process.argv.includes('--dry');
const arg = process.argv.find((a) => a.startsWith('--slugs='));
const REASONS_FILE = process.argv.find((a) => a.startsWith('--reasons='))?.slice('--reasons='.length);
const reasonsArg = process.argv.find((a) => a.startsWith('--reasons='));
const perSlug = new Map(REASONS_FILE
  ? JSON.parse(fs.readFileSync(REASONS_FILE, 'utf8')).map((row) => [row.slug, row.reason])
  : []);
const slugs = new Set([
  ...(arg?.slice('--slugs='.length) ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  ...perSlug.keys(),
]);
const REMOVED = 'tools/ingest/out/removed.json';
const reason =
  (process.argv.find((a) => a.startsWith('--reason='))?.slice('--reason='.length) ??
    'no game on the page');

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const gone = games.filter((game) => slugs.has(game.slug));
const notFound = [...slugs].filter((slug) => !games.some((game) => game.slug === slug));

if (!DRY) {
  fs.writeFileSync('data/games.json', `${JSON.stringify(games.filter((game) => !slugs.has(game.slug)), null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens.filter((row) => !slugs.has(row.slug)), null, 2)}\n`);

  // CREDITS.md keeps one table row per game, keyed by the repository link.
  const credits = fs.readFileSync('CREDITS.md', 'utf8').split('\n');
  const kept = credits.filter((line) => {
    const match = /\[([^\]]+)\]\((https:\/\/[^)]+)\)/.exec(line);
    if (!match) return true;
    return !gone.some((game) => line.includes(`](${game.repo})`) || line.startsWith(`| ${game.title} |`));
  });
  fs.writeFileSync('CREDITS.md', kept.join('\n'));

  fs.mkdirSync('public/shots/.removed', { recursive: true });
  for (const game of gone) {
    const shot = `public/shots/${game.slug}.webp`;
    if (fs.existsSync(shot)) fs.renameSync(shot, `public/shots/.removed/${game.slug}.webp`);
  }

  const log = fs.existsSync(REMOVED) ? JSON.parse(fs.readFileSync(REMOVED, 'utf8')) : [];
  const known = new Set(log.map((row) => row.slug));
  for (const game of gone) {
    if (known.has(game.slug)) continue;
    log.push({
      slug: game.slug,
      title: game.title,
      playUrl: game.playUrl,
      repo: game.repo,
      reason: perSlug.get(game.slug) ?? reason,
      removed: new Date().toISOString().slice(0, 10),
    });
  }
  fs.writeFileSync(REMOVED, `${JSON.stringify(log, null, 1)}\n`);
}

console.log('removed', gone.length, 'not found', notFound.length, notFound.join(', '));
console.log('games now', games.length - gone.length);
