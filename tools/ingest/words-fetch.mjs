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

// Order by how likely a visitor meets the game: the hero and the three sidekick
// rows first, then the games whose cards already hold a reviewed shot, then the
// newest years, which fill the top of each genre view.
const score = (slug) => {
  if (slug === 'mindustry') return 0;
  const sidekick = ['openttd', 'dcss', 'xonotic'].indexOf(slug);
  if (sidekick >= 0) return 1 + sidekick * 0.01;
  return 2;
};
const shots = new Map(
  JSON.parse(fs.readFileSync('data/screens.json', 'utf8')).map((row) => [row.slug, row.status]),
);
const ordered = audit
  .filter((row) => !done[row.slug])
  .map((row) => {
    const game = byslug.get(row.slug);
    const reviewed = shots.get(row.slug) === 'ok' || shots.get(row.slug) === 'recaptured' ? 0 : 1;
    return { row, key: [score(row.slug), reviewed, -(game?.year ?? 0), row.slug] };
  })
  .sort((a, b) => {
    for (let i = 0; i < a.key.length; i += 1) {
      if (a.key[i] < b.key[i]) return -1;
      if (a.key[i] > b.key[i]) return 1;
    }
    return 0;
  })
  .map((entry) => entry.row);

const todo = ordered.slice(0, LIMIT);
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
      // Only the start of a README matters: it carries the blurb and the controls.
      // Four kilobytes is enough and keeps a 150 game batch quick.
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
    readme: readme ? prose(readme.slice(0, 4096)) : '',
  });
}

fs.writeFileSync('tools/ingest/out/words-batch.json', `${JSON.stringify(batch, null, 1)}\n`);
console.log('batch', batch.length, 'done so far', Object.keys(done).length, 'todo', audit.length - Object.keys(done).length);
