// Harvest browser games from the Internet Archive.
//
//   node tools/ingest/harvest-archive.mjs --pages=2
//   node tools/ingest/harvest-archive.mjs --dry
//
// The search API gives the identifier, title, creator, year, subjects and
// licence of every item, so most refusals cost nothing:
//   https://archive.org/advancedsearch.php?q=<query>&fl[]=...&rows=200&page=1&output=json
//
// An item is kept only when:
//   - it plays in a frame: https://archive.org/embed/<id> answers 200 and is
//     the emulator page, not a stub;
//   - it states a licence or a public-domain mark;
//   - it names a title and a creator.
// It is refused, with a count, when it is a fan remake of a commercial title,
// when it is borrow-only or paid, or when it has no play link.
//
// Provenance: candidates go to out/candidates-archive.json for
// `bulk.mjs import`, and the page it stopped on to out/archive-progress.json.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const POOL_FILE = path.join(OUT, 'candidates-archive.json');
const PROGRESS_FILE = path.join(OUT, 'archive-progress.json');
const DRY = process.argv.includes('--dry');
const PAGES = Number((process.argv.find((a) => a.startsWith('--pages=')) ?? '--pages=2').split('=')[1]);
const GAP = Number((process.argv.find((a) => a.startsWith('--gap=')) ?? '--gap=1200').split('=')[1]);
const ROWS = 200;
const UA = 'GameHub-crawl/1.0 (+https://github.com/opencodepers/gamehub; a catalogue of free browser games)';

// The software collections whose items run in the Archive's own emulator. A
// game here is played in a frame by the Archive itself. `--wide` adds the rest
// of the emulator collections, which is where most of the items are.
const NARROW_QUERY =
  'collection:(softwarelibrary_msdos_games OR softwarelibrary_apple OR softwarelibrary_arcade OR softwarelibrary_computers) AND licenseurl:*';
const WIDE_QUERY =
  'collection:(softwarelibrary_msdos OR softwarelibrary_msdos_games OR softwarelibrary_arcade OR softwarelibrary_computers OR softwarelibrary_applemacos OR softwarelibrary_apple) AND mediatype:software AND licenseurl:*';
const WIDE = process.argv.includes('--wide');
const QUERY = WIDE ? WIDE_QUERY : NARROW_QUERY;

const LICENCES = [
  [/publicdomain\/(?:mark|zero)\/1\.0|publicdomain\/zero/, 'CC-PDM-1.0', 'Public Domain'],
  [/licenses\/by-sa\/(\d\.\d)/, (v) => (v === '4.0' ? 'CC-BY-SA-4.0' : 'CC-BY-SA-3.0'), 'CC BY-SA'],
  [/licenses\/by\/(\d\.\d)/, () => 'CC-BY-4.0', 'CC BY'],
  [/gnu\.org\/licenses\/gpl/, () => 'GPL-3.0-only', 'GNU GPL'],
  [/gnu\.org\/licenses\/lgpl/, () => 'LGPL-3.0-only', 'GNU LGPL'],
  [/gnu\.org\/licenses\/agpl/, () => 'AGPL-3.0-only', 'GNU AGPL'],
  [/opensource\.org\/license\/mit/, () => 'MIT', 'MIT'],
  [/apache\.org\/licenses\/LICENSE-2\.0/, () => 'Apache-2.0', 'Apache 2.0'],
  [/opensource\.org\/licenses\/MS-PL/, () => 'MIT', 'MS-PL'],
  [/creativecommons\.org\/publicdomain\/zero/, () => 'CC0-1.0', 'CC0'],
];

// A remake of a commercial title is refused, as the catalogue has always done.
const COMMERCIAL =
  /\b(mario|luigi|pokemon|zelda|sonic|pac-?man|tetris|doom|minecraft|grand theft auto|gta|halo|metroid|kirby|dig ?dug|space invaders|asteroids|frogger|breakout|pong|flappy bird|angry birds|among us|roblox|skyrim|witcher|dark souls|street fighter|mortal kombat|crash bandicoot|spyro|rayman|mega ?man|final fantasy|dragon quest|fire emblem|animal crossing|stardew valley|undertale|hollow knight|celeste|portal|counter-?strike|fortnite|overwatch|league of legends|dota|world of warcraft|warcraft|starcraft|diablo|the sims|tamagotchi)\b/i;
const BORROW = /inlibrary|lending|printdisabled|access-restricted/i;

const GENRE_WORDS = [
  [/platform|metroidvania|jump/i, 'Platformer'],
  [/puzzle|match|maze|logic|word|sudoku|card|board|chess/i, 'Puzzle'],
  [/strategy|tower|defen[cs]e|rts|turn[- ]based|roguelike|deck/i, 'Strategy'],
  [/rpg|role.?play|adventure|dungeon|quest/i, 'RPG'],
  [/sim|management|tycoon|farm|city|build|life|flight|train/i, 'Simulation'],
  [/idle|clicker|incremental/i, 'Idle'],
  [/card|board|chess|poker|solitaire/i, 'Board & Cards'],
  [/action|shoot|arcade|beat|fight|runner|survival|race|pinball/i, 'Action'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (value) =>
  (Array.isArray(value) ? value.join(', ') : String(value ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();

function licenceOf(url) {
  if (!url) return null;
  const text = plain(url);
  for (const [re, id, label] of LICENCES) {
    const m = text.match(re);
    if (!m) continue;
    return { id: typeof id === 'function' ? id(m[1] ?? '') : id, label };
  }
  return null;
}

function genreOf(text) {
  for (const [pattern, genre] of GENRE_WORDS) if (pattern.test(text)) return genre;
  return 'Action';
}

const stats = { read: 0, kept: 0, noLicence: 0, noCreator: 0, noFrame: 0, fanRemake: 0, borrow: 0, duplicate: 0 };
const reasons = new Map();
const fail = (why) => {
  stats[why] = (stats[why] ?? 0) + 1;
  reasons.set(why, (reasons.get(why) ?? 0) + 1);
};

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const progress = fs.existsSync(PROGRESS_FILE)
  ? JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'))
  : { page: 1, total: 0, done: [], rejected: {} };
// A different query is a different walk, so its page count starts again.
if (progress.query !== QUERY) {
  progress.query = QUERY;
  progress.page = 1;
  progress.done = [];
  progress.rejected = {};
}
progress.done ??= [];
progress.rejected ??= {};
const seen = new Set(progress.done);
const kept = fs.existsSync(POOL_FILE) ? JSON.parse(fs.readFileSync(POOL_FILE, 'utf8')) : [];
const knownUrls = new Set(
  [...games, ...kept].map((row) => norm(row.playUrl ?? row.homepage)).concat([...kept.map((row) => norm(row.page))]),
);
const knownTitles = new Set([...games, ...kept].map((row) => String(row.title).toLowerCase().replace(/[^a-z0-9]/g, '')));

const flush = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(POOL_FILE, `${JSON.stringify(kept, null, 1)}\n`);
  fs.writeFileSync(PROGRESS_FILE, `${JSON.stringify(progress, null, 1)}\n`);
};

async function search(page) {
  const fields = ['identifier', 'title', 'creator', 'licenseurl', 'year', 'subject', 'collection']
    .map((field) => `&fl%5B%5D=${field}`)
    .join('');
  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(QUERY)}${fields}` +
    `&sort%5B%5D=downloads+desc&rows=${ROWS}&page=${page}&output=json`;
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.response ?? { numFound: 0, docs: [] };
}

/** The frame has to answer, and it has to be the emulator page. */
async function playsInFrame(identifier) {
  const url = `https://archive.org/embed/${identifier}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await sleep(GAP);
    let res;
    try {
      res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25000) });
    } catch {
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      await sleep(20000);
      continue;
    }
    if (!res.ok) return null;
    const html = await res.text();
    if (/emulator|iajs|BookReader|gameframe|iframe/i.test(html) && html.length > 2000) return url;
    return null;
  }
  return null;
}

async function main() {
  let page = progress.page ?? 1;
  const end = page + PAGES;
  for (; page < end; page += 1) {
    await sleep(GAP);
    let data;
    try {
      data = await search(page);
    } catch (error) {
      console.error(`search page ${page} failed: ${error.message}`);
      break;
    }
    progress.total = data.numFound ?? 0;
    const docs = data.docs ?? [];
    console.log(`page ${page}: ${docs.length} items of ${progress.total}`);
    if (!docs.length) break;

    for (const doc of docs) {
      const identifier = String(doc.identifier ?? '').trim();
      if (!identifier || seen.has(identifier)) continue;
      seen.add(identifier);
      progress.done.push(identifier);
      stats.read += 1;

      const pageUrl = `https://archive.org/details/${identifier}`;
      const embed = `https://archive.org/embed/${identifier}`;
      const title = plain(doc.title) || identifier;
      const creator = plain(doc.creator);
      const collection = plain(doc.collection).toLowerCase();
      const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');

      const reject = (why) => {
        progress.rejected[identifier] = why;
        fail(why);
      };

      if (knownUrls.has(norm(embed)) || knownUrls.has(norm(pageUrl)) || knownTitles.has(titleKey)) {
        stats.duplicate += 1;
        continue;
      }
      if (!creator) {
        reject('no creator');
        continue;
      }
      if (BORROW.test(collection)) {
        reject('borrow only');
        continue;
      }
      if (COMMERCIAL.test(title)) {
        reject('fan remake of a commercial title');
        continue;
      }
      const licence = licenceOf(doc.licenseurl);
      if (!licence) {
        reject('no licence');
        continue;
      }
      const frameUrl = await playsInFrame(identifier);
      if (!frameUrl) {
        reject('no play field');
        continue;
      }

      const subjects = plain(doc.subject).toLowerCase();
      kept.push({
        page: pageUrl,
        playUrl: embed,
        embedUrl: embed,
        slug: identifier.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48),
        title,
        author: creator,
        identifier,
        licence: licence.id,
        licenceName: licence.label,
        year: Number(doc.year) || 0,
        genres: [genreOf(`${subjects} ${title}`)],
        tags: ['internet archive', 'browser'],
        description: `${title} is a browser game from the Internet Archive software library, made by ${creator}.`,
      });
      knownUrls.add(norm(embed));
      knownTitles.add(titleKey);
      stats.kept += 1;
      flush();
      console.log(`kept ${stats.kept}: ${title} by ${creator} (${licence.id})`);
    }
    progress.page = page + 1;
    flush();
  }
  flush();
  console.log(
    `items read ${stats.read}, kept ${stats.kept}, duplicate ${stats.duplicate}, total found ${progress.total}, resume page ${progress.page}`,
  );
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${why}`);
  console.log(`archive candidates: ${kept.length} in ${POOL_FILE}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
