// Re-check the pages the first audit could not read, slowly, three times.
import fs from 'node:fs';

const rows = fs.readFileSync('tools/ingest/out/audit.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const games = new Map(JSON.parse(fs.readFileSync('data/games.json', 'utf8')).map((g) => [g.slug, g]));
const bad = rows.filter((r) => r.status !== 200 || !r.html || (!r.canvas && !r.script));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const out = [];
for (const row of bad) {
  const game = games.get(row.slug);
  let last = row;
  for (let i = 0; i < 3; i += 1) {
    await sleep(2500);
    try {
      const res = await fetch(game.playUrl, {
        redirect: 'follow',
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',
          accept: 'text/html',
        },
        signal: AbortSignal.timeout(20000),
      });
      const type = res.headers.get('content-type') ?? '';
      const html = /text\/html/i.test(type) ? (await res.text()).slice(0, 400000) : '';
      last = {
        slug: row.slug,
        status: res.status,
        html: Boolean(html),
        canvas: /<canvas[\s>]/i.test(html),
        script: /<script[\s>]/i.test(html),
        pageTitle: (/<title[^>]*>([\s\S]{0,200}?)<\/title>/i.exec(html)?.[1] ?? '').trim(),
      };
      if (last.status === 200 && last.html && (last.canvas || last.script)) break;
    } catch (error) {
      last = { slug: row.slug, status: 0, html: false, canvas: false, script: false, error: String(error.message || error).slice(0, 40) };
    }
  }
  out.push(last);
  console.log('done', out.length, 'of', bad.length);
}
fs.writeFileSync('tools/ingest/out/audit-recheck.json', `${JSON.stringify(out, null, 1)}\n`);
const still = out.filter((r) => r.status !== 200 || !r.html || (!r.canvas && !r.script));
console.log('rechecked', out.length, 'still bad', still.length);
for (const r of still) console.log('-', r.slug, '|', games.get(r.slug)?.title, '|', r.status, r.error ?? '', (r.pageTitle ?? '').slice(0, 40));
