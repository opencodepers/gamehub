// Run the title blocklist over the queue that is already captured or waiting,
// so the new rule reaches rows the gate passed before the rule existed.
//
//   node tools/ingest/blocklist-scan.mjs            # report only
//   node tools/ingest/blocklist-scan.mjs --apply    # write the refusals
import fs from 'node:fs';
import { blockWhy } from './blocklist.mjs';

const CACHE = 'tools/ingest/out/bulk-cache.json';
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const inCatalogue = new Set(games.map((game) => game.slug));
const cache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
const apply = process.argv.includes('--apply');

let refused = 0;
const rows = [];
for (const row of Object.values(cache.repos)) {
  if (row.source !== 'itch') continue;
  if (row.capture?.slug && inCatalogue.has(row.capture.slug)) continue;
  const why = blockWhy({ title: row.title, description: row.description });
  if (!why) continue;
  refused += 1;
  rows.push({ title: row.title, why });
  if (apply) {
    row.gate = { status: 'reject', why, at: new Date().toISOString() };
    row.capture = null;
  }
}

if (apply) fs.writeFileSync(CACHE, `${JSON.stringify(cache, null, 1)}\n`);
for (const row of rows) console.log(`  ${row.why}: ${row.title}`);
console.log(`${apply ? 'refused' : 'would refuse'} ${refused} rows`);
