// Harvest open-source games from the big curated lists.
// Usage:
//   node tools/ingest/harvest-lists.mjs --dry
//   node tools/ingest/harvest-lists.mjs --max=400 --minutes=7
//
// Lists, in order:
//   1. leereilly/games            repo link plus a "Play it now!" link
//   2. awesome-gamedev, Games     same bullet shape
//   3. kaigani/HTML5-games-list   repo link only, so the play page is looked up
//
// A game is kept only when its repo states an OSI licence and a play page
// answers. A repo with no play page after the list link, the repository's own
// pages site and its README is skipped as `noPlay`.
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED, get, licenceFromId, repoLicence } from './licence.mjs';

const OUT = 'tools/ingest/out';
const DRY = process.argv.includes('--dry');
const MAX = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '--max=400').split('=')[1]);
const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) ?? '--minutes=7').split('=')[1]);
const STOP_AT = Date.now() + MINUTES * 60000;
const PROGRESS = path.join(OUT, 'lists-progress.json');
const CANDIDATES = path.join(OUT, 'candidates-lists.json');

const LISTS = [
  { name: 'leereilly/games', url: 'https://raw.githubusercontent.com/leereilly/games/master/README.md', section: null },
  { name: 'awesome-gamedev', url: 'https://raw.githubusercontent.com/Calinou/awesome-gamedev/master/README.md', section: /^##+\s*Games\b/im },
  { name: 'awesome-html5-games', url: 'https://raw.githubusercontent.com/kaigani/HTML5-games-list/master/README.md', section: null },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const REPO = /^https:\/\/(?:github\.com|gitlab\.com|codeberg\.org)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/;
const stats = { read: {}, licence: 0, noPlay: 0, kept: 0, duplicate: 0, listFailed: [] };

const progress = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) : {};
progress.licences = progress.licences ?? {};
progress.done = progress.done ?? [];
const saved = fs.existsSync(CANDIDATES) ? JSON.parse(fs.readFileSync(CANDIDATES, 'utf8')) : [];
const kept = [...saved];
const done = new Set(progress.done);

const flush = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);
  fs.writeFileSync(CANDIDATES, `${JSON.stringify(kept, null, 1)}\n`);
};

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'));
const knownUrls = new Set([...games, ...pool].map((g) => norm(g.playUrl ?? g.homepage)));
const knownTitles = new Set([...games, ...pool].map((g) => String(g.title).toLowerCase().replace(/[^a-z0-9]/g, '')));
const knownRepos = new Set([...games, ...pool].map((g) => norm(g.repo)));

/** A page that answers 200 with HTML. */
async function live(url) {
  try {
    const res = await get(url, 20000);
    if (!res.ok) return false;
    const type = res.headers.get('content-type') ?? '';
    if (type && !/text\/html/i.test(type)) return false;
    const body = (await res.text()).slice(0, 3000).toLowerCase();
    return body.includes('<html') || body.includes('<!doctype');
  } catch {
    return false;
  }
}

/** Bullet lines with a repo link; the first other link is the play page. */
function parseList(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!/^\s*[*-]\s+\[/.test(line)) continue;
    const links = [...line.matchAll(/\[([^\]]*)\]\((https?:[^)\s]+)\)/g)].map((m) => ({ text: m[1], url: m[2] }));
    const repoLink = links.find((link) => REPO.test(link.url));
    if (!repoLink) continue;
    const play = links.find((link) => link !== repoLink && /^https?:/.test(link.url) && !REPO.test(link.url) && !/github\.com\/([^/]+)\/([^/]+)\/(issues|wiki|blob)/.test(link.url));
    rows.push({ title: repoLink.text.replace(/[*`]/g, '').trim(), repo: repoLink.url.match(REPO)[0], playUrl: play ? play.url : '' });
  }
  return rows;
}

/** The repository's own pages site, then a play link in its README. */
async function findPlayPage(repo) {
  const full = repo.replace(/^https:\/\/[^/]+\//, '');
  const [owner, name] = full.split('/');
  const pages = `https://${owner.toLowerCase()}.github.io/${name}/`;
  if (await live(pages)) return pages;
  for (const branch of ['HEAD']) {
    for (const file of ['README.md', 'readme.md', 'README.MD']) {
      const res = await get(`https://raw.githubusercontent.com/${full}/${branch}/${file}`, 15000).catch(() => null);
      if (!res || !res.ok) continue;
      const text = await res.text();
      const candidate = [...text.matchAll(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)]
        .filter((m) => /play|demo|live|browser|in your browser/i.test(m[1]))
        .map((m) => m[2])
        .find((url) => /github\.io|itch\.io|netlify\.app|vercel\.app|surge\.sh|glitch\.me/.test(url));
      if (candidate && (await live(candidate))) return candidate;
      break;
    }
  }
  return '';
}

function slugOf(title, repo) {
  const base = repo.replace(/^https:\/\/[^/]+\//, '').split('/')[1] ?? title;
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function consider(row, listName) {
  if (kept.length >= MAX || Date.now() > STOP_AT) return;
  const key = norm(row.repo);
  if (done.has(key)) return;
  done.add(key);
  progress.done.push(key);

  const titleKey = row.title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!row.title || knownRepos.has(key) || knownTitles.has(titleKey)) {
    stats.duplicate += 1;
    return;
  }
  if (!(key in progress.licences)) progress.licences[key] = await repoLicence(key.replace(/^https:\/\/[^/]+\//, ''));
  const licence = licenceFromId(progress.licences[key]) ?? progress.licences[key];
  if (!licence || !ALLOWED.has(licence)) return;
  stats.licence += 1;

  const playUrl = row.playUrl && (await live(row.playUrl)) ? row.playUrl : await findPlayPage(row.repo);
  if (!playUrl) {
    stats.noPlay += 1;
    flush();
    return;
  }
  if (knownUrls.has(norm(playUrl))) {
    stats.duplicate += 1;
    flush();
    return;
  }

  kept.push({
    slug: slugOf(row.title, row.repo),
    title: row.title,
    repo: row.repo,
    licence,
    homepage: playUrl,
    playUrl,
    description: `${row.title}, an open-source browser game. Source: ${row.repo}.`,
    list: listName,
    source: 'lists',
  });
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
  knownRepos.add(key);
  stats.kept += 1;
  console.error(`kept ${kept.length} [${listName}]: ${row.title} (${licence}) ${playUrl}`);
  flush();
}

async function main() {
  let index = 0;
  for (const list of LISTS) {
    if (kept.length >= MAX || Date.now() > STOP_AT) break;
    let text = '';
    try {
      const res = await get(list.url, 30000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      text = await res.text();
    } catch (error) {
      stats.listFailed.push(`${list.name}: ${error.message}`);
      console.error(`list failed: ${list.name}: ${error.message}`);
      continue;
    }
    if (list.section) {
      const at = text.search(list.section);
      if (at < 0) {
        stats.listFailed.push(`${list.name}: no Games section`);
        console.error(`list failed: ${list.name}: no Games section`);
        continue;
      }
      text = text.slice(at);
    }
    const rows = parseList(text);
    stats.read[list.name] = rows.length;
    console.error(`${list.name}: ${rows.length} entries`);
    if (!rows.length) {
      stats.listFailed.push(`${list.name}: no entries parsed`);
      continue;
    }
    for (const row of rows) {
      if (kept.length >= MAX || Date.now() > STOP_AT) break;
      await consider(row, list.name);
      index += 1;
    }
  }
  flush();
  console.log('lists', stats.read, 'rest', stats);
  if (DRY) {
    for (const c of kept.slice(0, 15)) console.log(`${c.slug} | ${c.licence} | ${c.playUrl}`);
    console.log(`dry: would write ${kept.length}, wrote nothing`);
  }
  console.log(`pool file: ${CANDIDATES} with ${kept.length}; resume after ${index} entries`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
