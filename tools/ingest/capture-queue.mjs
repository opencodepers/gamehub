// Queue for the capture pass over the drawn cards the README route gave up on.
// Usage: node tools/ingest/capture-queue.mjs [--limit=120]
// Writes tools/ingest/out/capture-queue.json and prints the count.
import fs from 'node:fs';

const limit = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const readme = fs.existsSync('tools/ingest/out/readme-auto.json')
  ? JSON.parse(fs.readFileSync('tools/ingest/out/readme-auto.json', 'utf8'))
  : {};
const drawn = new Set(screens.filter((r) => r.status === 'placeholder').map((r) => r.slug));
const gaveUp = new Set(['no-image-link', 'no-suitable-image', 'no-readme']);

const queue = games
  .filter((g) => drawn.has(g.slug) && gaveUp.has(readme[g.slug]?.status))
  .map((g) => ({ slug: g.slug, playUrl: g.playUrl }));

const out = limit ? queue.slice(0, limit) : queue;
fs.writeFileSync('tools/ingest/out/capture-queue.json', `${JSON.stringify(out, null, 1)}\n`);
console.log('queued', out.length, 'of', queue.length, 'drawn cards without a README image');
