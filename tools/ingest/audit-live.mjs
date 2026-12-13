// Check every play page in the catalogue, one line per game.
// Usage: node tools/ingest/audit-live.mjs [--limit=0] [--concurrency=16]
//
// For each game the play URL is fetched. The row records the final status, the
// final URL, whether the page holds a canvas or a script, and the page title.
// Nothing is changed here; prune-audit.mjs reads the result.
import fs from 'node:fs';

const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);
const CONCURRENCY = Number((process.argv.find((a) => a.startsWith('--concurrency=')) ?? '--concurrency=16').split('=')[1]);
const OUT = 'tools/ingest/out/audit.jsonl';

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const queue = LIMIT ? games.slice(0, LIMIT) : games;

async function check(game) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(game.playUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36' },
    });
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/html/i.test(type)) {
      return { slug: game.slug, status: res.status, finalUrl: res.url, html: false, canvas: false, script: false, pageTitle: '' };
    }
    const html = (await res.text()).slice(0, 400000);
    const pageTitle = (/<title[^>]*>([\s\S]{0,200}?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim();
    return {
      slug: game.slug,
      status: res.status,
      finalUrl: res.url,
      html: true,
      canvas: /<canvas[\s>]/i.test(html),
      script: /<script[\s>]/i.test(html),
      pageTitle,
    };
  } catch (error) {
    return { slug: game.slug, status: 0, finalUrl: game.playUrl, html: false, canvas: false, script: false, pageTitle: '', error: String(error.message || error).slice(0, 60) };
  } finally {
    clearTimeout(timer);
  }
}

const out = fs.createWriteStream(OUT);
let cursor = 0;
let done = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < queue.length) {
      const game = queue[cursor];
      cursor += 1;
      const row = await check(game);
      out.write(`${JSON.stringify(row)}\n`);
      done += 1;
      if (done % 100 === 0) console.log('checked', done, 'of', queue.length);
    }
  }),
);
out.end();
console.log('audit rows', done);
