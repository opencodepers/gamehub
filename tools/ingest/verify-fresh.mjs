// Check every harvested candidate that is not in the catalogue yet.
//
// Usage: node tools/ingest/verify-fresh.mjs [--concurrency=20] [--limit=0]
//
// A candidate is kept only when its page answers 200 as HTML and holds a canvas
// or a script, which is what a playable browser game has. The final URL after
// redirects is recorded, so two candidates that land on the same page count as
// one. Writes tools/ingest/out/fresh-verified.jsonl as it goes, so a stopped
// run keeps its work.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const FILES = [
  'pool.json',
  'verified.json',
  'pool-new.json',
  'candidates-topics2.json',
  'candidates-topics.json',
  'candidates-repos.json',
  'candidates-jam.json',
  'candidates-ldjam.json',
  'candidates-js13k-archive.json',
  'candidates-named-topics.json',
  'archive-pool.json',
];
const UA = 'gamehub-ingest/1.2 (+https://github.com/opencodepers/gamehub)';
const CONCURRENCY = Number((process.argv.find((a) => a.startsWith('--concurrency=')) ?? '--concurrency=20').split('=')[1]);
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);
const RESULT = path.join(OUT, 'fresh-verified.jsonl');
const PROGRESS = path.join(OUT, 'fresh-verify-progress.json');

const norm = (u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();
const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');

const BAD_HOSTS =
  /(itch\.io\/(?!.*\/(web|play))|steampowered|play\.google|apps\.apple|nuget\.org|readthedocs|youtube\.com|youtu\.be|discord\.|patreon|ko-fi|wikipedia|npmjs\.com|gitlab\.com|bitbucket\.org)/i;
const SKIP_WORDS =
  /(asset pack|game engine|engine for|framework|library|plugin|sdk|api client|editor only|tutorial|sample project|boilerplate|starter kit|template)/i;

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const knownUrl = new Set(games.map((g) => norm(g.playUrl)));
const knownRepo = new Set(games.map((g) => norm(g.repo)));
const knownSlug = new Set(games.map((g) => g.slug));
const knownTitle = new Set(games.map((g) => g.title.toLowerCase().replace(/[^a-z0-9]/g, '')));

const seenUrl = new Set(knownUrl);
const seenRepo = new Set(knownRepo);
const queue = [];
for (const file of FILES) {
  const p = path.join(OUT, file);
  if (!fs.existsSync(p)) continue;
  const rows = JSON.parse(fs.readFileSync(p, 'utf8'));
  for (const row of rows) {
    const playUrl = clean(row.playUrl ?? row.homepage);
    if (!playUrl) continue;
    if (!row.licence) continue;
    const url = norm(playUrl);
    const repo = norm(row.repo);
    if (seenUrl.has(url)) continue;
    if (repo && seenRepo.has(repo)) continue;
    if (SKIP_WORDS.test(`${row.title ?? ''} ${row.description ?? ''}`)) continue;
    if (BAD_HOSTS.test(playUrl)) continue;
    seenUrl.add(url);
    if (repo) seenRepo.add(repo);
    queue.push({ ...row, playUrl });
  }
}
console.log('queue', queue.length, 'after the catalogue and the pools are taken out');

const done = new Set();
if (fs.existsSync(RESULT)) {
  for (const line of fs.readFileSync(RESULT, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      done.add(row.key);
    } catch {
      /* a half-written last line is fine */
    }
  }
  console.log('already checked', done.size);
}

const todo = queue.filter((row) => !done.has(norm(row.playUrl)));
console.log('to check', todo.length);

const out = fs.createWriteStream(RESULT, { flags: 'a' });
const stats = { checked: 0, kept: 0, http: 0, notHtml: 0, noGame: 0, error: 0, duplicateFinal: 0 };
const finalUrls = new Set();
let index = 0;

function titleOf(html) {
  return decode((/<title[^>]*>([^<]{2,160})<\/title>/i.exec(html) ?? [])[1] ?? '').replace(/\s+/g, ' ').trim();
}

function decode(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function meta(html, keys) {
  for (const key of keys) {
    const re = new RegExp(
      `<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']{10,400})["']`,
      'i',
    );
    const hit = re.exec(html) ?? new RegExp(
      `<meta[^>]+content=["']([^"']{10,400})["'][^>]*(?:name|property)=["']${key}["']`,
      'i',
    ).exec(html);
    if (hit) return decode(hit[1]).replace(/\s+/g, ' ').trim();
  }
  return '';
}

async function check(row) {
  const started = Date.now();
  try {
    const res = await fetch(row.playUrl, {
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      stats.http += 1;
      return { ...row, pass: false, why: `http ${res.status}` };
    }
    const type = res.headers.get('content-type') ?? '';
    if (!/html|xml|text\/plain/.test(type)) {
      stats.notHtml += 1;
      return { ...row, pass: false, why: `type ${type.slice(0, 30)}` };
    }
    const html = (await res.text()).slice(0, 400000);
    if (!/<canvas|<script[^>]+src=|new Phaser|kaboom\(|BABYLON|THREE\.|createGame|requestAnimationFrame/i.test(html)) {
      stats.noGame += 1;
      return { ...row, pass: false, why: 'no canvas or script' };
    }
    const finalUrl = clean(res.url || row.playUrl);
    const title = titleOf(html) || row.title || '';
    const description =
      meta(html, ['description', 'og:description', 'twitter:description']) || (row.description ?? '');
    const image = meta(html, ['og:image', 'twitter:image']);
    return {
      ...row,
      pass: true,
      key: norm(row.playUrl),
      finalUrl,
      pageTitle: title.slice(0, 160),
      metaDesc: String(description).slice(0, 400),
      ogImage: image,
      ms: Date.now() - started,
    };
  } catch (error) {
    stats.error += 1;
    return { ...row, pass: false, why: String(error?.message ?? error).slice(0, 60) };
  }
}

async function worker() {
  while (index < todo.length) {
    const row = todo[index++];
    if (LIMIT && stats.checked >= LIMIT) return;
    const result = await check(row);
    stats.checked += 1;
    if (result.pass) {
      if (finalUrls.has(norm(result.finalUrl))) {
        stats.duplicateFinal += 1;
      } else if (knownSlug.has(result.slug) || knownTitle.has((result.title ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))) {
        stats.duplicateFinal += 1;
      } else {
        finalUrls.add(norm(result.finalUrl));
        stats.kept += 1;
        out.write(`${JSON.stringify(result)}\n`);
      }
    }
    if (stats.checked % 100 === 0) {
      console.log(JSON.stringify(stats), 'of', todo.length);
      fs.writeFileSync(PROGRESS, `${JSON.stringify({ ...stats, total: todo.length }, null, 1)}\n`);
    }
  }
}

await Promise.all([...Array(CONCURRENCY)].map(worker));
out.end();
fs.writeFileSync(PROGRESS, `${JSON.stringify({ ...stats, total: todo.length }, null, 1)}\n`);
console.log('done', JSON.stringify(stats));
