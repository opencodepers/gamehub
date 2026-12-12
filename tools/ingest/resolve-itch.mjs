// Replace an itch.io game page with its play frame.
// Usage: node tools/ingest/resolve-itch.mjs
//
// A capture of the game page shows the page around the game, and the page is
// slow to load. The play frame is https://itch.io/embed-upload/<id>, which is
// the canvas on its own. This rewrites the pool's playUrl for itch pages and
// keeps the page address in itchPage.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const POOL = path.join(OUT, 'pool.json');
const GAP = 3000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pool = JSON.parse(fs.readFileSync(POOL, 'utf8'));
const done = JSON.parse(fs.readFileSync(path.join(OUT, 'capture3-done.json'), 'utf8'));
const queue = pool.filter((g) => g.source === 'ldjam' && !done[g.slug] && !g.itchPage && /\/\/([a-z0-9-]+\.)?itch\.io\//.test(g.playUrl ?? '') && !/embed-upload/.test(g.playUrl ?? ''));
console.log(`itch pages to resolve: ${queue.length}`);

let resolved = 0;
for (const game of queue) {
  await sleep(GAP);
  try {
    const res = await fetch(game.playUrl, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) {
      console.log(`${res.status} ${game.playUrl}`);
      continue;
    }
    const html = await res.text();
    const upload = html.match(/embed-upload\\?\/(\d+)/)?.[1];
    if (!upload) {
      console.log(`no play frame: ${game.playUrl}`);
      continue;
    }
    game.itchPage = game.playUrl;
    game.playUrl = `https://itch.io/embed-upload/${upload}?color=333333`;
    resolved += 1;
    console.log(`ok ${game.slug} -> ${game.playUrl}`);
  } catch (error) {
    console.log(`error ${game.playUrl}: ${error.message}`);
  }
}

fs.writeFileSync(POOL, `${JSON.stringify(pool, null, 1)}\n`);
console.log(`resolved ${resolved} of ${queue.length}`);
