// Add the curated-list candidates to the verified pool, with the page facts the
// writers need. Usage: node tools/ingest/merge-list-candidates.mjs
//
// A candidate is kept only when its play page answers with HTML and the page has
// a script or a canvas. Page title, meta description, social image and README
// prose are fetched the same way harvest-new-pools.mjs does it.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const candidates = JSON.parse(fs.readFileSync(`${OUT}/candidates-lists.json`, 'utf8'));
const pool = JSON.parse(fs.readFileSync(`${OUT}/pool-new.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const clean = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const known = new Set([...pool, ...games].map((r) => clean(r.homepage ?? r.playUrl).toLowerCase()));
const knownRepo = new Set([...pool, ...games].map((r) => clean(r.repo).toLowerCase()));
const knownSlug = new Set([...pool, ...games].map((r) => r.slug));

async function page(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 (GameHub check)' } });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (!/html|xml/.test(type)) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function prose(md) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>|]/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, ' • ')
    .replace(/\n/g, ' ')
    .trim()
    .slice(0, 900);
}

const added = [];
for (const row of candidates) {
  const play = clean(row.playUrl ?? row.homepage);
  if (!play || known.has(play.toLowerCase()) || knownRepo.has(clean(row.repo).toLowerCase())) continue;
  const html = await page(play);
  if (!html) continue;
  if (!/<canvas|<script[^>]+src=|new Phaser|kaboom\(|BABYLON|THREE\./i.test(html)) continue;
  const pageTitle = (/<title[^>]*>([^<]{2,140})<\/title>/i.exec(html)?.[1] ?? '').trim();
  const metaDesc = (
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']{10,300})["']/i.exec(html)?.[1] ??
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{10,300})["']/i.exec(html)?.[1] ??
    ''
  ).trim();
  const og = (/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? '').trim();
  let image = '';
  try {
    image = og ? new URL(og, play).href : '';
  } catch {
    image = '';
  }
  let readme = '';
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(clean(row.repo));
  if (m) {
    for (const file of ['README.md', 'readme.md']) {
      const text = await page(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/${file}`, 9000);
      if (text) {
        readme = prose(text.slice(0, 4096));
        break;
      }
    }
  }
  let slug = row.slug;
  while (knownSlug.has(slug)) slug = `${slug}-2`;
  knownSlug.add(slug);
  known.add(play.toLowerCase());
  knownRepo.add(clean(row.repo).toLowerCase());
  added.push({
    slug,
    title: row.title,
    repo: row.repo,
    licence: row.licence,
    homepage: play,
    description: row.description ?? '',
    pageTitle,
    metaDesc,
    ogImage: image,
    readme,
    source: row.list ?? 'list',
  });
}

fs.writeFileSync(`${OUT}/pool-new.json`, `${JSON.stringify([...pool, ...added], null, 1)}\n`);
console.log('added', added.length, 'to the pool, total', pool.length + added.length);
