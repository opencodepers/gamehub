// Harvest js13kGames entries from the public per-year entry list.
// Usage: node tools/ingest/harvest-js13k.mjs [--dry]
//
// Source: the site sitemap lists every entry page as
//   https://js13kgames.com/<year>/games/<slug>
// and every entry is open source. The licence comes from the js13kGames org
// repos through the GitHub API (one sweep of /orgs/js13kGames/repos), because
// the entry page itself is client-rendered. The play URL is the play host the
// catalogue already uses: https://play.js13kgames.com/<slug>.
import fs from 'node:fs';
import path from 'node:path';
import { LICENCES, normaliseLicence } from './harvest.mjs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const DRY = process.argv.includes('--dry');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FIRST_YEAR = 2012;

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, ...headers } });
  if (!res.ok) return null;
  return res;
}

/** Every entry page the site lists, with its year. */
async function entryList() {
  const res = await get('https://js13kgames.com/sitemap.xml');
  if (!res) throw new Error('sitemap did not answer');
  const xml = await res.text();
  const entries = [];
  for (const match of xml.matchAll(/<loc>https:\/\/js13kgames\.com\/(\d{4})\/games\/([a-z0-9-]+)<\/loc>/g)) {
    const year = Number(match[1]);
    if (year < FIRST_YEAR) continue;
    entries.push({ year, slug: match[2], page: `https://js13kgames.com/${match[1]}/games/${match[2]}` });
  }
  return entries;
}

/** name -> { licence, description, homepage } for the whole org, one sweep. */
async function orgLicences() {
  const map = new Map();
  for (let page = 1; page <= 40; page += 1) {
    const res = await get(
      `https://api.github.com/orgs/js13kGames/repos?per_page=100&page=${page}&sort=full_name`,
      { accept: 'application/vnd.github+json' },
    );
    if (!res) break;
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const repo of batch) {
      map.set(repo.name.toLowerCase(), {
        licence: normaliseLicence(repo.license?.spdx_id ?? ''),
        description: (repo.description ?? '').replace(/\s+/g, ' ').trim(),
        homepage: repo.homepage ?? '',
      });
    }
    if (batch.length < 100) break;
    await sleep(6500); // unauthenticated core API allows 60 calls an hour
  }
  return map;
}

function titleFromSlug(slug) {
  return slug
    .split('-')
    .map((word) => (word.length <= 2 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(' ');
}

function pitchFor(title, year, note) {
  if (note && note.length > 20 && note.length < 120) return note.replace(/\.$/, '');
  return `A small browser game from the js13kGames ${year} jam: one zip, 13 kB, and it runs in the tab.`;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const poolFile = path.join(OUT, 'pool.json');
  const pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : [];
  const knownRepos = new Set(games.map((g) => g.repo.replace(/\/+$/, '').toLowerCase()));
  const knownUrls = new Set(games.map((g) => g.playUrl.replace(/\/+$/, '').toLowerCase()));
  const knownTitles = new Set(games.map((g) => g.title.toLowerCase().replace(/[^a-z0-9]/g, '')));
  for (const item of pool) {
    knownRepos.add(String(item.repo ?? '').replace(/\/+$/, '').toLowerCase());
    knownUrls.add(String(item.playUrl ?? '').replace(/\/+$/, '').toLowerCase());
    knownTitles.add(String(item.title ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''));
  }

  console.log('reading the entry list...');
  const entries = await entryList();
  const perYear = {};
  for (const entry of entries) perYear[entry.year] = (perYear[entry.year] ?? 0) + 1;
  console.log(`entries: ${entries.length}`, perYear);

  console.log('reading the org repo licences...');
  const licences = await orgLicences();
  console.log(`org repos seen: ${licences.size}`);

  const candidates = [];
  const dropped = { duplicate: 0, noLicence: 0, noRepo: 0 };
  for (const entry of entries) {
    const repoUrl = `https://github.com/js13kGames/${entry.slug}`;
    const licence = licences.get(entry.slug.toLowerCase());
    if (!licence) dropped.noRepo += 1;
    if (!licence?.licence) {
      dropped.noLicence += 1;
      continue;
    }
    if (!LICENCES.has(licence.licence)) {
      dropped.noLicence += 1;
      continue;
    }
    const playUrl = `https://play.js13kgames.com/${entry.slug}`;
    const title = titleFromSlug(entry.slug);
    const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (knownRepos.has(repoUrl.toLowerCase()) || knownUrls.has(playUrl.toLowerCase()) || knownTitles.has(titleKey)) {
      dropped.duplicate += 1;
      continue;
    }
    candidates.push({
      slug: entry.slug,
      title,
      repo: repoUrl,
      licence: licence.licence,
      homepage: playUrl,
      playUrl,
      description: pitchFor(title, entry.year, licence.description),
      year: entry.year,
      source: 'js13k-year',
    });
  }

  console.log(`candidates: ${candidates.length}`);
  console.log('dropped:', dropped);

  if (DRY) {
    console.log('dry run: nothing written');
    console.log(candidates.slice(0, 10).map((c) => `${c.slug} | ${c.licence} | ${c.playUrl}`).join('\n'));
    return;
  }
  fs.writeFileSync(path.join(OUT, 'candidates-js13k-year.json'), `${JSON.stringify(candidates, null, 1)}\n`);
  console.log('wrote tools/ingest/out/candidates-js13k-year.json');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
