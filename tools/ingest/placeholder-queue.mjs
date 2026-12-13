// Which drawn cards to try next.
// Usage: node tools/ingest/placeholder-queue.mjs --limit=60 > out/queue.json
//
// Only placeholder rows whose play page is not on itch.io or archive.org: those
// two hosts are slow or rate limited, so they go in their own pass.
// Rows whose reason starts with `tried1` are skipped: a later pass tried them.
import fs from 'node:fs';

const limit = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=60').split('=')[1]);
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const slow = /^https?:\/\/([^/]*\.)?(itch\.io|archive\.org)\//i;
const done = new Set(screens.filter((r) => /^tried\d/.test(r.reason ?? '')).map((r) => r.slug));
const drawn = new Set(screens.filter((r) => r.status === 'placeholder').map((r) => r.slug));

const queue = games
  .filter((g) => drawn.has(g.slug) && !done.has(g.slug) && !slow.test(g.playUrl))
  .slice(0, limit)
  .map((g) => ({ slug: g.slug, playUrl: g.playUrl }));

fs.mkdirSync('tools/ingest/out', { recursive: true });
fs.writeFileSync('tools/ingest/out/placeholder-queue.json', `${JSON.stringify(queue, null, 1)}\n`);
console.log('queued', queue.length, 'of', drawn.size, 'drawn cards');
