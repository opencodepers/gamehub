// Harvest browser games from the Internet Archive.
// Usage:
//   node tools/ingest/harvest-archive.mjs --dry
//   node tools/ingest/harvest-archive.mjs --pages=3
//
// The plain search API gives the identifier, title, creator, year and licence
// of every item, so both gates are checked before a capture:
//   https://archive.org/advancedsearch.php?q=<query>&fl[]=...&rows=200&page=<n>&output=json
// The play page is https://archive.org/embed/<identifier>.
// Provenance: the search is written to tools/ingest/out/archive-pool.json and
// the page it stopped on to archive-progress.json, so the next run carries on.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const POOL_FILE = path.join(OUT, 'archive-pool.json');
const PROGRESS_FILE = path.join(OUT, 'archive-progress.json');
const DRY = process.argv.includes('--dry');
const PAGES = Number((process.argv.find((a) => a.startsWith('--pages=')) ?? '--pages=2').split('=')[1]);
const ROWS = 200;
// The first run used the three game collections and found 231 items.
// WIDER (not run yet): the same licence gate over every playable collection,
// sorted by downloads. Set QUERY to this and start at page 1 when it runs.
//   collection:(softwarelibrary_msdos OR softwarelibrary_msdos_games
//     OR softwarelibrary_arcade OR softwarelibrary_computers
//     OR softwarelibrary_applemacos) AND licenseurl:*
const QUERY = 'collection:(softwarelibrary_msdos_games OR softwarelibrary_apple OR softwarelibrary_arcade) AND licenseurl:*';
const WIDER_QUERY =
  'collection:(softwarelibrary_msdos OR softwarelibrary_msdos_games OR softwarelibrary_arcade OR softwarelibrary_computers OR softwarelibrary_applemacos) AND licenseurl:*';

// Licence name for the catalogue, read from the item's own licence URL.
const LICENCES = [
  [/publicdomain\/(?:mark|zero)\/1\.0|publicdomain\/zero/, 'CC-PDM-1.0', 'Public Domain Mark'],
  [/licenses\/by-sa\/(\d\.\d)/, (v) => (v === '4.0' ? 'CC-BY-SA-4.0' : 'CC-BY-SA-3.0'), 'CC BY-SA'],
  [/licenses\/by\/(\d\.\d)/, () => 'CC-BY-4.0', 'CC BY'],
  [/licenses\/gpl|gnu\.org\/licenses\/gpl/, () => 'GPL-3.0-only', 'GNU GPL'],
  [/gnu\.org\/licenses\/lgpl/, () => 'LGPL-3.0-only', 'GNU LGPL'],
  [/gnu\.org\/licenses\/agpl/, () => 'AGPL-3.0-only', 'GNU AGPL'],
  [/opensource\.org\/license\/mit/, () => 'MIT', 'MIT'],
  [/apache\.org\/licenses\/LICENSE-2\.0/, () => 'Apache-2.0', 'Apache 2.0'],
  [/opensource\.org\/licenses\/MS-PL/, () => 'MIT', 'MS-PL'],
];

function licenceOf(url) {
  if (!url) return null;
  const text = String(url).trim();
  for (const [re, id, label] of LICENCES) {
    const m = text.match(re);
    if (!m) continue;
    const value = typeof id === 'function' ? id(m[1] ?? '') : id;
    return { id: value, label: `${label} (${text})`, url: text };
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { read: 0, noLicence: 0, kept: 0, duplicate: 0 };

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const poolPath = path.join(OUT, 'pool.json');
const pool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
const knownUrls = new Set([...games, ...pool].map((g) => String(g.playUrl ?? g.homepage ?? '').toLowerCase().replace(/\/+$/, '')));
const knownTitles = new Set([...games, ...pool].map((g) => String(g.title).toLowerCase().replace(/[^a-z0-9]/g, '')));

const progress = fs.existsSync(PROGRESS_FILE) ? JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')) : { page: 1, total: 0, done: [] };
progress.done = progress.done ?? [];
const seen = new Set(progress.done);
const kept = fs.existsSync(POOL_FILE) ? JSON.parse(fs.readFileSync(POOL_FILE, 'utf8')) : [];

const flush = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(POOL_FILE, `${JSON.stringify(kept, null, 1)}\n`);
  fs.writeFileSync(PROGRESS_FILE, `${JSON.stringify(progress, null, 1)}\n`);
};

async function search(page) {
  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(QUERY)}` +
    '&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=licenseurl&fl%5B%5D=year&fl%5B%5D=downloads' +
    `&sort%5B%5D=downloads+desc&rows=${ROWS}&page=${page}&output=json`;
  const res = await fetch(url, { headers: { 'user-agent': 'gamehub-catalogue/1.0 (+https://opencodepers.github.io/gamehub/)' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.response ?? { numFound: 0, docs: [] };
}

function plain(value) {
  if (Array.isArray(value)) return value.join(', ');
  return String(value ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function main() {
  let page = progress.page ?? 1;
  const end = page + PAGES;
  for (; page < end; page += 1) {
    await sleep(1200);
    let data;
    try {
      data = await search(page);
    } catch (error) {
      console.error(`search page ${page} failed: ${error.message}`);
      break;
    }
    progress.total = data.numFound ?? 0;
    const docs = data.docs ?? [];
    console.error(`page ${page}: ${docs.length} items of ${progress.total}`);
    if (!docs.length) break;

    for (const doc of docs) {
      const identifier = String(doc.identifier ?? '').trim();
      if (!identifier || seen.has(identifier)) continue;
      seen.add(identifier);
      progress.done.push(identifier);
      stats.read += 1;

      const playUrl = `https://archive.org/embed/${identifier}`;
      const title = plain(doc.title) || identifier;
      const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (knownUrls.has(playUrl.toLowerCase()) || knownTitles.has(titleKey)) {
        stats.duplicate += 1;
        continue;
      }
      const licence = licenceOf(doc.licenseurl);
      if (!licence) {
        stats.noLicence += 1;
        continue;
      }
      kept.push({
        slug: identifier.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
        title,
        author: plain(doc.creator) || 'Internet Archive contributor',
        identifier,
        source: 'archive',
        licence: licence.id,
        licenceName: licence.label,
        licenceUrl: licence.url,
        homepage: playUrl,
        playUrl,
        year: Number(doc.year) || 0,
        description: `${title}, from the Internet Archive software library, run in the browser.`,
      });
      knownUrls.add(playUrl.toLowerCase());
      knownTitles.add(titleKey);
      stats.kept += 1;
    }
    progress.page = page + 1;
    flush();
  }
  flush();
  console.log('items read', stats.read, stats, 'total found', progress.total, 'resume page', progress.page);
  if (DRY) console.log(`dry: would keep ${kept.length}, wrote nothing`);
  console.log(`archive pool: ${kept.length} items in ${POOL_FILE}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
