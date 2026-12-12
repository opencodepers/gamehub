// Harvest free HTML5 games from itch.io.
// Usage:
//   node tools/ingest/harvest-itch.mjs --dry
//   node tools/ingest/harvest-itch.mjs --max=500 --minutes=9
//
// Walk: the free HTML5 tag, then the jam list newest first and each jam's
// HTML5 submissions. Keep a game only when its page links a source repository
// and that repository states an OSI licence. The catalogue promises open
// source, so a page with no repo link, or a repo with no licence, is skipped.
//
// itch.io answers 429 to a fast walker. Every request waits between calls and
// a 429 backs off; if it keeps refusing, the run stops and says so.
//
// 2026-12-12: itch.io rate-limited this walker. Game pages and jam entry pages
// returned 429 Too Many Requests (openresty) at 6.5 s spacing, and a game page
// still returned 429 after 40 s and again after another 40 s. At 25 s spacing a
// tag page and one game page answered 200 while a jam entry page stayed 429.
// The walk needs about two requests per game, so at that pace 500 candidates is
// hours of work. The walk stopped there and no page was fetched by other means.
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED, get, licenceFromId, repoLicence } from './licence.mjs';

const OUT = 'tools/ingest/out';
const DRY = process.argv.includes('--dry');
const MAX = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '--max=500').split('=')[1]);
const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) ?? '--minutes=9').split('=')[1]);
const STOP_AT = Date.now() + MINUTES * 60000;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const GAP = 6500;
const PROGRESS = path.join(OUT, 'itch-progress.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
let lastCall = 0;
const stats = { pages: 0, games: 0, noRepo: 0, noLicence: 0, duplicate: 0, blocked: 0, dead: 0, kept: 0 };

const progress = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) : { licences: {} };
const save = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);
};

/** One polite request: a fixed gap, and a long pause when itch says 429. */
async function fetchPage(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wait = Math.max(0, lastCall + GAP - Date.now());
    if (wait) await sleep(wait);
    lastCall = Date.now();
    let res;
    try {
      res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' }, signal: AbortSignal.timeout(30000) });
    } catch {
      await sleep(4000);
      continue;
    }
    stats.pages += 1;
    if (res.status === 429) {
      console.error(`429 from itch.io on ${url}: waiting 40 s`);
      await sleep(40000);
      continue;
    }
    if (!res.ok) {
      console.error(`itch.io ${res.status} on ${url}`);
      return '';
    }
    return res.text();
  }
  stats.blocked += 1;
  return '';
}

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const poolFile = path.join(OUT, 'pool.json');
const pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : [];
const knownUrls = new Set([...games, ...pool].map((g) => norm(g.playUrl ?? g.homepage)));
const knownTitles = new Set([...games, ...pool].map((g) => String(g.title).toLowerCase().replace(/[^a-z0-9]/g, '')));
const knownAuthors = new Set([...games, ...pool].map((g) => String(g.author ?? '').toLowerCase()));
const seenPages = new Set(pool.filter((g) => g.source === 'itch' && g.itchPage).map((g) => g.itchPage));
const kept = [];

const unescape = (text) =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

function slugOf(url, title) {
  const fromUrl = url.replace(/^https?:\/\//, '').split('.itch.io/')[1] ?? '';
  return (fromUrl || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Game pages the walker found: author.itch.io/slug */
function gameLinks(html) {
  const found = new Set();
  for (const m of html.matchAll(/href="(https:\/\/([a-z0-9-]+)\.itch\.io\/([a-z0-9-]+))"/g)) {
    if (m[2] === 'www' || m[2] === 'static' || m[2] === 'itch') continue;
    found.add(m[1]);
  }
  return [...found];
}

function jamLinks(html) {
  const found = new Set();
  for (const m of html.matchAll(/href="(\/jam\/([a-z0-9-]+))"/g)) found.add(m[1]);
  return [...found];
}

async function considerGame(pageUrl) {
  if (kept.length >= MAX || Date.now() > STOP_AT) return;
  if (seenPages.has(pageUrl)) return;
  seenPages.add(pageUrl);
  const html = await fetchPage(pageUrl);
  if (!html) return;
  stats.games += 1;

  const titleRaw = html.match(/<h1[^>]*class="game_title"[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
  const title = unescape(titleRaw.replace(/<[^>]+>/g, '').replace(/\s+by\s+.*$/i, '').trim());
  const byLine = unescape((html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').replace(/<[^>]+>/g, '').match(/\sby\s+(.+)$/i)?.[1] ?? '');
  const author = (byLine || pageUrl.split('//')[1].split('.itch.io')[0]).trim();
  // The play frame lives in a JSON string, where the slash is escaped.
  const upload = html.match(/embed-upload\\?\/(\d+)/)?.[1] ?? '';
  if (!title || !upload) {
    stats.dead += 1;
    return;
  }
  const playUrl = `https://itch.io/embed-upload/${upload}?color=333333`;
  const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (knownUrls.has(norm(playUrl)) || knownTitles.has(titleKey)) {
    stats.duplicate += 1;
    return;
  }

  const repoMatch = html.match(/href="(https:\/\/(?:github\.com|gitlab\.com|codeberg\.org)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/|\?|#|")/);
  if (!repoMatch) {
    stats.noRepo += 1;
    return;
  }
  const repo = repoMatch[1].replace(/\.git$/, '');
  const fullName = repo.replace(/^https:\/\/[^/]+\//, '');
  if (!(fullName in progress.licences)) progress.licences[fullName] = await repoLicence(fullName);
  const licence = licenceFromId(progress.licences[fullName]) ?? progress.licences[fullName];
  if (!licence || !ALLOWED.has(licence)) {
    stats.noLicence += 1;
    return;
  }

  const description = unescape(
    (html.match(/<div[^>]*class="[^"]*formatted_description[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ).slice(0, 280);

  kept.push({
    slug: slugOf(pageUrl, title),
    title,
    author,
    repo,
    licence,
    itchPage: pageUrl,
    homepage: playUrl,
    playUrl,
    description: description || `${title}, a free browser game on itch.io, by ${author}.`,
    source: 'itch',
  });
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
  knownAuthors.add(author.toLowerCase());
  stats.kept += 1;
  console.error(`kept ${kept.length}: ${title} by ${author} (${licence})`);
}

async function main() {
  // 1. The free HTML5 tag, newest first.
  for (let page = 1; page <= 8 && kept.length < MAX && Date.now() < STOP_AT; page += 1) {
    const html = await fetchPage(`https://itch.io/games/free/tag-html5?page=${page}`);
    if (!html) break;
    const links = gameLinks(html);
    console.error(`tag page ${page}: ${links.length} games, kept ${kept.length}`);
    if (!links.length) break;
    for (const link of links) {
      if (kept.length >= MAX || Date.now() > STOP_AT) break;
      await considerGame(link);
    }
  }

  // 2. Jams, newest first, then each jam's HTML5 submissions.
  if (kept.length < MAX && Date.now() < STOP_AT) {
    const list = await fetchPage('https://itch.io/jams');
    const jams = jamLinks(list).slice(0, 12);
    console.error(`jams: ${jams.length}`);
    for (const jam of jams) {
      if (kept.length >= MAX || Date.now() > STOP_AT) break;
      for (let page = 1; page <= 4 && kept.length < MAX && Date.now() < STOP_AT; page += 1) {
        const html = await fetchPage(`https://itch.io${jam}/entries?tag=html5&page=${page}`);
        if (!html) break;
        const links = gameLinks(html);
        console.error(`${jam} page ${page}: ${links.length} games, kept ${kept.length}`);
        if (!links.length) break;
        for (const link of links) {
          if (kept.length >= MAX || Date.now() > STOP_AT) break;
          await considerGame(link);
        }
      }
    }
  }
  save();

  console.log('requests', stats.pages, stats);
  if (DRY) {
    for (const c of kept.slice(0, 20)) console.log(`${c.slug} | ${c.licence} | ${c.playUrl}`);
    console.log(`dry: would write ${kept.length}, wrote nothing`);
    return;
  }
  fs.writeFileSync(path.join(OUT, 'candidates-itch.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`wrote ${path.join(OUT, 'candidates-itch.json')} with ${kept.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
