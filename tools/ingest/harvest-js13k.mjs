// Harvest the whole js13kGames archive.
// Usage:
//   node tools/ingest/harvest-js13k.mjs --dry      print what it would keep, write nothing
//   node tools/ingest/harvest-js13k.mjs            write out/candidates-js13k-archive.json
//
// Three reads per year, no browser:
//   1. https://js13kgames.com/<year>/games.xml   the entry list (title, author, slug)
//   2. https://js13kgames.com/g/<slug>           one JSON per entry: name, authors, source repo
//   3. raw.githubusercontent.com                the licence: package.json "license", then LICENSE files
//
// The jam only asks that the source is public, so an entry is kept only when we
// can read a licence we can put in the catalogue. Anything else is counted and
// dropped.
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const DRY = process.argv.includes('--dry');
const ONLY = Number((process.argv.find((a) => a.startsWith('--year=')) ?? '').split('=')[1] ?? 0);
const YEARS = ONLY ? [ONLY] : [2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
const UA = 'gamehub-catalogue/1.0 (+https://opencodepers.github.io/gamehub/)';
const PROGRESS = path.join(OUT, 'js13k-archive-progress.json');

const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib',
  'Unlicense', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0',
  'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only', 'AGPL-3.0-only',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();

async function get(url, timeout = 20000) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeout) });
  return res;
}

/** Map a licence file body or an SPDX id to the catalogue's allow-list. */
function licenceFromText(text) {
  if (!text) return null;
  const t = text.replace(/\s+/g, ' ').slice(0, 4000);
  const lower = t.toLowerCase();
  if (/mit license|permission is hereby granted, free of charge/i.test(t)) return 'MIT';
  if (/apache license,?\s*version 2\.0/i.test(t)) return 'Apache-2.0';
  if (/mozilla public license,?\s*version 2\.0/i.test(t)) return 'MPL-2.0';
  if (/gnu affero general public license/i.test(t)) return /version 3/i.test(t) ? 'AGPL-3.0-only' : null;
  if (/gnu lesser general public license/i.test(t)) return /version 3/i.test(t) ? 'LGPL-3.0-only' : null;
  if (/gnu general public license/i.test(t)) {
    if (/version 3/i.test(t)) return 'GPL-3.0-only';
    if (/version 2/i.test(t)) return 'GPL-2.0-only';
    return null;
  }
  if (/this is free and unencumbered software released into the public domain/i.test(t)) return 'Unlicense';
  if (/cc0 1\.0 universal|creative commons zero/i.test(t)) return 'CC0-1.0';
  if (/attribution 4\.0 international|cc by 4\.0/i.test(t)) return 'CC-BY-4.0';
  if (/isc license/i.test(t) || (/permission to use, copy, modify, and\/or distribute this software/i.test(t) && lower.includes('provided that the above copyright notice'))) return 'ISC';
  if (/zlib license|altered source versions must be plainly marked/i.test(t)) return 'Zlib';
  if (/redistribution and use in source and binary forms/i.test(t)) {
    if (/neither the name|names of its contributors/i.test(t)) return 'BSD-3-Clause';
    return 'BSD-2-Clause';
  }
  return null;
}

function licenceFromId(id) {
  const clean = String(id ?? '').replace(/^\(|\)$/g, '').split(' OR ')[0].split(' AND ')[0].trim();
  return ALLOWED.has(clean) ? clean : null;
}

/** Read the licence the repo itself states. */
async function repoLicence(repo) {
  const base = `https://raw.githubusercontent.com/${repo}/HEAD/`;
  try {
    const pkg = await get(`${base}package.json`, 12000);
    if (pkg.ok) {
      const text = await pkg.text();
      const m = text.match(/"license"\s*:\s*"([^"]+)"/);
      const id = m ? licenceFromId(m[1]) : null;
      if (id) return id;
    }
  } catch {
    /* no package.json, keep going */
  }
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'LICENCE']) {
    try {
      const res = await get(`${base}${name}`, 12000);
      if (!res.ok) continue;
      const id = licenceFromText(await res.text());
      if (id) return id;
    } catch {
      /* try the next name */
    }
  }
  return null;
}

function parseRss(xml, year) {
  const items = [];
  for (const block of xml.split('<item>').slice(1)) {
    const title = (block.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? '';
    const link = (block.match(/<link>([\s\S]*?)<\/link>/) ?? [])[1] ?? '';
    const slug = (link.match(/\/games\/([^/<\s]+)$/) ?? [])[1] ?? '';
    if (!slug) continue;
    items.push({ slug, title: decode(title), year });
  }
  return items;
}

function decode(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function plain(html, max = 120) {
  const text = decode(String(html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text;
  const line = (first.length >= 20 ? first : text).replace(/\s+/g, ' ').slice(0, max).trim();
  return line.replace(/[.,;:]$/, '');
}

function titleOf(raw, slug) {
  const t = decode(raw ?? '').replace(/\s+/g, ' ').trim();
  if (t.length >= 2) return t;
  return slug.split('-').map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
}

/** Map: run `fn` over items with a small pool. */
async function pool(items, size, fn) {
  const out = [];
  let i = 0;
  const workers = [...Array(size)].map(async () => {
    while (i < items.length) {
      const at = i++;
      out[at] = await fn(items[at], at);
    }
  });
  await Promise.all(workers);
  return out;
}

async function main() {
  const progress = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) : { done: {}, editions: {} };
  const entries = [];
  const yearStats = {};

  for (const year of YEARS) {
    let xml = '';
    try {
      const res = await get(`https://js13kgames.com/${year}/games.xml`, 30000);
      if (!res.ok) { yearStats[year] = { listed: 0, error: res.status }; continue; }
      xml = await res.text();
    } catch (e) {
      yearStats[year] = { listed: 0, error: String(e.message).slice(0, 40) };
      continue;
    }
    const items = parseRss(xml, year);
    yearStats[year] = { listed: items.length };
    entries.push(...items);
    console.error(`${year}: ${items.length} entries`);
    await sleep(300);
  }

  // One JSON per entry: name, authors, source repo.
  const meta = await pool(entries, 8, async (item) => {
    const key = `${item.year}/${item.slug}`;
    if (progress.done[key]) return progress.done[key];
    let data = null;
    try {
      const res = await get(`https://js13kgames.com/g/${item.slug}`, 15000);
      if (res.ok) data = await res.json();
    } catch {
      data = null;
    }
    const row = data
      ? {
          name: decode(data.name ?? ''),
          authors: (data.authors ?? []).map((a) => a.name).filter(Boolean),
          source: String(data.source ?? ''),
          description: plain(data.description, 130),
          edition: data.edition ?? null,
        }
      : null;
    progress.done[key] = row;
    return row;
  });
  if (!DRY) fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);

  // Licence per repo, cached.
  const repos = [...new Set(meta.filter(Boolean).map((m) => m.source).filter((s) => /^[\w.-]+\/[\w.-]+$/.test(s)))];
  const licences = progress.licences ?? {};
  const unknown = repos.filter((r) => !(r in licences));
  const found = await pool(unknown, 8, async (repo) => {
    const id = await repoLicence(repo);
    licences[repo] = id;
    return id;
  });
  console.error(`licences: read ${found.filter(Boolean).length} of ${unknown.length} new repos`);
  progress.licences = licences;
  if (!DRY) fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);

  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const knownRepos = new Set(games.map((g) => norm(g.repo)));
  const knownUrls = new Set(games.map((g) => norm(g.playUrl)));
  const knownSlugs = new Set(games.map((g) => g.slug));
  const knownTitles = new Set(games.map((g) => g.title.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const poolFile = path.join(OUT, 'pool.json');
  if (fs.existsSync(poolFile)) {
    for (const p of JSON.parse(fs.readFileSync(poolFile, 'utf8'))) {
      if (p.repo) knownRepos.add(norm(p.repo));
      knownUrls.add(norm(p.playUrl ?? p.homepage));
      knownSlugs.add(p.slug);
    }
  }

  const kept = [];
  const drops = { duplicate: 0, noSource: 0, noLicence: 0, noTitle: 0 };
  const seen = new Set();
  entries.forEach((item, i) => {
    const m = meta[i];
    if (!m || !/^[\w.-]+\/[\w.-]+$/.test(m.source)) { drops.noSource += 1; return; }
    const licence = licences[m.source];
    if (!licence) { drops.noLicence += 1; return; }
    const playUrl = `https://play.js13kgames.com/${item.slug}/`;
    const repo = `https://github.com/${m.source}`;
    const title = titleOf(m.name || item.title, item.slug);
    if (!title || title.length < 2) { drops.noTitle += 1; return; }
    const slug = item.slug.toLowerCase();
    const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seen.has(`r:${norm(repo)}`) || seen.has(`u:${norm(playUrl)}`) || seen.has(`s:${slug}`)) { drops.duplicate += 1; return; }
    if (knownRepos.has(norm(repo)) || knownUrls.has(norm(playUrl)) || knownSlugs.has(slug) || knownTitles.has(titleKey)) {
      drops.duplicate += 1;
      return;
    }
    seen.add(`r:${norm(repo)}`);
    seen.add(`u:${norm(playUrl)}`);
    seen.add(`s:${slug}`);
    const author = m.authors[0] ?? '';
    const line = m.description
      ? `${m.description}`
      : `${title} is a small browser game from the js13kGames ${item.year} jam${author ? `, by ${author}` : ''}.`;
    kept.push({
      slug,
      title,
      repo,
      licence,
      homepage: playUrl,
      playUrl,
      description: `${line.replace(/[.]$/, '')}. js13kGames ${item.year}${author ? `, by ${author}` : ''}.`.slice(0, 240),
      year: item.year,
      author,
      source: 'js13k-archive',
    });
  });

  console.log('per year:', JSON.stringify(yearStats));
  console.log(`entries ${entries.length}, kept ${kept.length}`, drops);
  if (DRY) {
    for (const c of kept.slice(0, 30)) console.log(`${c.slug} | ${c.licence} | ${c.playUrl} | ${c.title}`);
    console.log(`dry: would write ${kept.length} candidates, wrote nothing`);
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'candidates-js13k-archive.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`wrote ${path.join(OUT, 'candidates-js13k-archive.json')}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
