// Gather the source text for a batch of the words pass.
// Usage: node tools/ingest/words-fetch.mjs [--limit=40]
//
// Reads tools/ingest/out/text-audit.json, skips everything on the done list, and
// for the next games writes title, genre, tags, licence, the play page title and
// meta description, and the first prose of the README. The output is for a
// person to read before writing a pitch: nothing is rewritten here.
import fs from 'node:fs';

const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=40').split('=')[1]);
const audit = JSON.parse(fs.readFileSync('tools/ingest/out/text-audit.json', 'utf8'));
const doneFile = 'tools/ingest/out/text-done.json';
const done = fs.existsSync(doneFile) ? JSON.parse(fs.readFileSync(doneFile, 'utf8')) : {};
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const byslug = new Map(games.map((g) => [g.slug, g]));

async function get(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameHub words pass)' } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function prose(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\[[^\]]+\]:.*$/gm, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>|]/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, ' • ')
    .replace(/\n/g, ' ')
    .trim()
    .slice(0, 900);
}

const todo = audit.filter((row) => !done[row.slug]).slice(0, LIMIT);
const batch = [];
for (const row of todo) {
  const game = byslug.get(row.slug);
  if (!game) continue;
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(game.repo.replace(/\/$/, ''));
  let readme = null;
  if (m) {
    for (const file of ['README.md', 'readme.md', 'README.rst']) {
      readme = await get(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/${file}`);
      if (readme) break;
    }
  }
  const page = await get(game.playUrl);
  const pageTitle = page ? (/<title[^>]*>([^<]{3,140})<\/title>/i.exec(page)?.[1] ?? '').trim() : '';
  const metaDesc = page
    ? (/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{10,300})["']/i.exec(page)?.[1] ??
       /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{10,300})["']/i.exec(page)?.[1] ??
       '').trim()
    : '';
  batch.push({
    slug: game.slug,
    title: game.title,
    genre: game.genre,
    players: game.players,
    year: game.year,
    licence: game.licence,
    tags: game.tags,
    pitch: game.pitch,
    description: game.description,
    pageTitle,
    metaDesc,
    readme: readme ? prose(readme) : '',
  });
}

fs.writeFileSync('tools/ingest/out/words-batch.json', `${JSON.stringify(batch, null, 1)}\n`);
console.log('batch', batch.length, 'done so far', Object.keys(done).length, 'todo', audit.length - Object.keys(done).length);
