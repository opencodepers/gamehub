// Harvest curated open-source game lists into game candidates.
//
// Usage:
//   node tools/ingest/harvest-lists.mjs --dry
//   node tools/ingest/harvest-lists.mjs [--max 400] [--no-probe]
//
// Sources, each read as text:
//   1. Trilarion/opensourcegames: the generated Web table of contents points at
//      one small markdown file per game, and that file holds Play, Code
//      repository and Code license.
//   2. awesome-html5-games and the other HTML5 / open-source game lists.
//   3. awesome-gamedev, Games section only.
//   4. The FreeGameDev wiki list of free games (with a Wayback fallback).
//
// An item is kept only with a repository URL, a play URL and an SPDX id on the
// allow list. The licence comes from the list when it states one, otherwise
// from the repo's own LICENSE/COPYING file, which costs no API request.
//
// Output: tools/ingest/out/candidates-lists.json, plus a licence cache in
// tools/ingest/out/lists-progress.json so a second run repeats no work.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.0 (+https://github.com/opencodepers/gamehub)';
const DRY = process.argv.includes('--dry');
const NO_PROBE = process.argv.includes('--no-probe');
const numArg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const MAX = numArg('--max', 600);

/** Every licence we can credit, with the spellings the lists and licence files use. */
const ALLOWED = {
  MIT: ['mit', 'expat'],
  ISC: ['isc'],
  'BSD-2-Clause': ['bsd-2-clause', 'bsd 2-clause', 'simplified bsd'],
  'BSD-3-Clause': ['bsd-3-clause', 'bsd 3-clause', 'new bsd'],
  'Apache-2.0': ['apache-2.0', 'apache 2.0', 'apache license'],
  'MPL-2.0': ['mpl-2.0', 'mozilla public license 2.0', 'mozilla public license, v. 2.0'],
  Zlib: ['zlib'],
  Unlicense: ['unlicense', 'public domain dedication'],
  'CC0-1.0': ['cc0-1.0', 'cc0 1.0', 'cc0'],
  'CC-BY-4.0': ['cc-by-4.0', 'cc by 4.0'],
  'CC-BY-SA-4.0': ['cc-by-sa-4.0', 'cc by-sa 4.0'],
  'GPL-2.0-only': ['gpl-2.0-only', 'gpl-2.0', 'gplv2', 'gnu gplv2', 'gnu general public license v2'],
  'GPL-2.0-or-later': ['gpl-2.0-or-later', 'gplv2+', 'gpl-2.0+'],
  'GPL-3.0-only': ['gpl-3.0-only', 'gpl-3.0', 'gplv3', 'gnu gplv3', 'gnu general public license v3'],
  'GPL-3.0-or-later': ['gpl-3.0-or-later', 'gplv3+', 'gpl-3.0+'],
  'LGPL-2.1-only': ['lgpl-2.1-only', 'lgpl-2.1', 'lgplv2.1', 'gnu lgplv2.1'],
  'LGPL-3.0-only': ['lgpl-3.0-only', 'lgpl-3.0', 'lgplv3', 'gnu lgplv3'],
  'AGPL-3.0-only': ['agpl-3.0-only', 'agpl-3.0', 'agplv3'],
  'AGPL-3.0-or-later': ['agpl-3.0-or-later', 'agplv3+'],
};

const REPO_URL = /^https?:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)\/[^/\s]+\/[^/\s#?]+/i;
const STORE = /(store\.steampowered\.com|gog\.com|epicgames\.com|itch\.io\/download|play\.google\.com|apps\.apple\.com|microsoft\.com\/store|nintendo\.com|playstation\.com|xbox\.com)/i;
// The lists mix games with engines, libraries and tooling. A game is what is left.
const NOT_A_GAME =
  /\b(engine|framework|library|\bapi\b|\bsdk\b|toolkit|editor|boilerplate|template|starter kit|benchmark|collection|asset pack|awesome list|\bwiki\b|\bcli\b|terminal version)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Run fn over items with a fixed number in flight. */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

const candidatesFile = path.join(OUT, 'candidates-lists.json');
const progressFile = path.join(OUT, 'lists-progress.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const cleanUrl = (url) => String(url ?? '').trim().replace(/[).,;]+$/, '').replace(/\/+$/, '');
const sleepMs = 150;

async function get(url, accept = 'text/html') {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept },
        redirect: 'follow',
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 429 || res.status === 403) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return { ok: false, status: res.status, text: '' };
      return { ok: true, status: res.status, text: await res.text(), url: res.url };
    } catch {
      await sleep(1200 * (attempt + 1));
    }
  }
  return { ok: false, status: 0, text: '' };
}

/** SPDX id from any spelling, or ''. */
function normaliseLicence(raw) {
  const text = String(raw ?? '').toLowerCase().trim();
  if (!text) return '';
  for (const [id, names] of Object.entries(ALLOWED)) {
    if (names.some((n) => text === n || text.startsWith(`${n} `) || text.includes(`${n} `) || text.endsWith(` ${n}`))) {
      return id;
    }
  }
  return '';
}

/** Licence from the first line of a repo's own licence file. */
function licenceFromText(text) {
  const head = String(text ?? '').slice(0, 1200).toLowerCase();
  if (!head) return '';
  if (/mit license|permission is hereby granted, free of charge/.test(head)) return 'MIT';
  if (/apache license/.test(head)) return 'Apache-2.0';
  if (/mozilla public license/.test(head)) return 'MPL-2.0';
  if (/gnu affero general public license/.test(head)) return /version 3/.test(head) ? 'AGPL-3.0-only' : '';
  if (/gnu lesser general public license/.test(head)) {
    if (/version 3/.test(head)) return 'LGPL-3.0-only';
    if (/version 2\.1/.test(head)) return 'LGPL-2.1-only';
    return '';
  }
  if (/gnu general public license/.test(head)) {
    if (/version 3/.test(head)) return 'GPL-3.0-only';
    if (/version 2/.test(head)) return 'GPL-2.0-only';
    return '';
  }
  if (/isc license|permission to use, copy, modify, and\/or distribute this software/.test(head)) return 'ISC';
  if (/redistribution and use in source and binary forms/.test(head)) {
    return /neither the name|endorse or promote/.test(String(text).slice(0, 3000).toLowerCase())
      ? 'BSD-3-Clause'
      : 'BSD-2-Clause';
  }
  if (/this is free and unencumbered software released into the public domain/.test(head)) return 'Unlicense';
  if (/cc0 1\.0|creative commons zero/.test(head)) return 'CC0-1.0';
  if (/creative commons attribution-sharealike 4\.0|cc by-sa 4\.0/.test(head)) return 'CC-BY-SA-4.0';
  if (/creative commons attribution 4\.0|cc by 4\.0/.test(head)) return 'CC-BY-4.0';
  if (/zlib license/.test(head)) return 'Zlib';
  return '';
}

const LICENCE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'COPYING.md', 'LICENCE', 'LICENSE-MIT'];

function repoParts(repo) {
  const m = String(repo).match(REPO_URL);
  if (!m) return null;
  try {
    const u = new URL(cleanUrl(m[0]));
    const [owner, name] = u.pathname.replace(/^\//, '').split('/');
    if (!owner || !name) return null;
    return { host: u.hostname.replace(/^www\./, ''), owner, name: name.replace(/\.git$/, '') };
  } catch {
    return null;
  }
}

const progress = readJson(progressFile, { licences: {}, play: {} });
function saveProgress() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(progressFile, `${JSON.stringify(progress, null, 1)}\n`);
}

/** Licence for a repo, cached. */
async function licenceFor(repo, listLicence) {
  const fromList = normaliseLicence(listLicence);
  if (fromList) return fromList;
  const key = cleanUrl(repo).toLowerCase();
  if (key in progress.licences) return progress.licences[key] || '';
  const parts = repoParts(repo);
  if (!parts) return '';
  let found = '';
  if (parts.host === 'github.com') {
    for (const file of LICENCE_FILES) {
      const res = await get(`https://raw.githubusercontent.com/${parts.owner}/${parts.name}/HEAD/${file}`, 'text/plain');
      if (res.ok && res.text.trim()) {
        found = licenceFromText(res.text);
        if (found) break;
      }
      await sleep(120);
    }
  }
  progress.licences[key] = found;
  saveProgress();
  return found;
}

/** A playable page for a repo that the list names but gives no play link. */
async function playUrlFor(repo) {
  const parts = repoParts(repo);
  if (!parts) return '';
  const key = cleanUrl(repo).toLowerCase();
  if (key in progress.play) return progress.play[key] || '';
  const tries =
    parts.host === 'github.com'
      ? [`https://${parts.owner.toLowerCase()}.github.io/${parts.name}/`, `https://${parts.owner.toLowerCase()}.github.io/`]
      : [];
  let found = '';
  for (const url of tries) {
    const res = await get(url, 'text/html');
    if (res.ok && /<canvas|<script|game/i.test(res.text.slice(0, 20000)) && !/\b404\b/.test(res.text.slice(0, 300))) {
      found = cleanUrl(res.url || url);
      break;
    }
    await sleep(120);
  }
  progress.play[key] = found;
  saveProgress();
  return found;
}

/** Markdown link targets on one line, with reference definitions resolved. */
function linksOnLine(line, refs) {
  const out = [];
  for (const m of line.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) out.push({ url: cleanUrl(m[1]) });
  for (const m of line.matchAll(/\]\[([^\]]+)\]/g)) {
    const url = refs[m[1].toLowerCase()];
    if (url) out.push({ url: cleanUrl(url) });
  }
  for (const m of line.matchAll(/<(https?:\/\/[^>\s]+)>/g)) out.push({ url: cleanUrl(m[1]) });
  for (const m of line.matchAll(/(?<![("'<])\bhttps?:\/\/[^\s)\]]+/g)) out.push({ url: cleanUrl(m[0]) });
  return out;
}

function refDefinitions(text) {
  const refs = {};
  for (const m of text.matchAll(/^\[([^\]]+)\]:\s*<?(https?:\/\/[^\s>]+)>?/gm)) refs[m[1].toLowerCase()] = cleanUrl(m[2]);
  return refs;
}

function titleFromLine(line) {
  const m = line.match(/^\s*[-*+]\s+\*\*\[?([^\]*]+)\]?/);
  if (m) return m[1].trim();
  const n = line.match(/^\s*[-*+]\s+\[([^\]]+)\]/);
  if (n) return n[1].trim();
  return '';
}

function slugOf(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function plainDescription(text, fallbackTitle) {
  let t = String(text ?? '')
    .replace(/\[([^\]]+)\]\[[^\]]+\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:,\s]+/, '')
    .trim();
  t = t.split(/(?<=[.!?])\s/)[0] ?? t;
  t = t.replace(/\.$/, '');
  if (t.length > 118) t = `${t.slice(0, 115).trim()}…`;
  if (t.length < 12) return `A free browser game: ${fallbackTitle}.`;
  return t;
}

// ---------------------------------------------------------------- sources ---

/** Trilarion: the Web table of contents, then one markdown file per game. */
async function fromTrilarion(items) {
  const [toc, gamesToc] = await Promise.all([
    get('https://raw.githubusercontent.com/Trilarion/opensourcegames/master/entries/tocs/_web.md', 'text/plain'),
    get('https://raw.githubusercontent.com/Trilarion/opensourcegames/master/entries/tocs/_games.md', 'text/plain'),
  ]);
  if (!toc.ok) return 0;
  // The Web table also lists engines, frameworks and tools. The games table
  // holds entries only, so the Web rows are intersected with it.
  const gameFiles = new Set([...gamesToc.text.matchAll(/\(\.\.\/([^)]+)\)/g)].map((m) => m[1]));
  const rows = [...toc.text.matchAll(/^- \*\*\[([^\]]+)\]\(\.\.\/([^)]+)\)\*\* \(([^)]*)\)/gm)].filter(
    ([, , file]) => !gamesToc.ok || gameFiles.has(file),
  );
  const wanted = rows.slice(0, MAX);
  await mapLimit(wanted, 8, async ([, title, file, meta]) => {
    const entry = await get(
      `https://raw.githubusercontent.com/Trilarion/opensourcegames/master/entries/${file}`,
      'text/plain',
    );
    if (!entry.ok) return;
    const text = entry.text;
    const play = text.match(/^- Play: (.+)$/m)?.[1] ?? '';
    const repoLine = text.match(/^- Code repository: (.+)$/m)?.[1] ?? '';
    const licence = text.match(/^- Code license: (.+)$/m)?.[1] ?? '';
    const repo = (repoLine.match(/https?:\/\/[^\s,]+/) ?? [])[0] ?? '';
    if (!repo || !REPO_URL.test(repo)) return;
    const playUrl = (play.match(/https?:\/\/[^\s,]+/) ?? [])[0] ?? '';
    const after = text.split(/^- Developer:.*$/m)[1] ?? text.split(/^- Code dependency:.*$/m)[1] ?? '';
    const desc =
      after
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 7 && !l.startsWith('-') && !l.startsWith('#') && !/^(see|home|play|engine|build|download|state|media|inspiration)\b/i.test(l)) ?? '';
    items.push({
      source: 'lists/trilarion',
      title: title.trim(),
      repo: cleanUrl(repo),
      playUrl: playUrl ? cleanUrl(playUrl) : '',
      licenceRaw: licence,
      description: desc,
      meta,
    });
  });
  return rows.length;
}

/** A markdown list, optionally limited to one section. */
async function fromMarkdown(items, { source, url, section = '' }) {
  const res = await get(url, 'text/plain');
  if (!res.ok) return 0;
  const refs = refDefinitions(res.text);
  let body = res.text;
  if (section) {
    const start = body.search(new RegExp(`^##\\s+${section}\\s*#*\\s*$`, 'mi'));
    if (start > -1) {
      const rest = body.slice(start + 1);
      const end = rest.search(/^##\s+[^#\s]/m);
      body = end > -1 ? rest.slice(0, end) : rest;
    } else {
      return 0;
    }
  }
  let count = 0;
  for (const line of body.split('\n')) {
    if (!/^\s*[-*+]\s/.test(line)) continue;
    const links = linksOnLine(line, refs);
    const repo = links.map((l) => l.url).find((u) => REPO_URL.test(u));
    if (!repo) continue;
    const play =
      links.map((l) => l.url).find((u) => !REPO_URL.test(u) && /^https?:/i.test(u) && !STORE.test(u)) ?? '';
    const title = titleFromLine(line);
    if (!title) continue;
    const licenceText = (line.match(/\[([^\]]*(gpl|mit|apache|mpl|isc|bsd|zlib|unlicense|cc0|expat|public domain|mozilla)[^\]]*)\]/gi) ?? [])
      .map((m) => m.replace(/[[\]]/g, ''))
      .join(' ');
    items.push({
      source,
      title,
      repo: cleanUrl(repo),
      playUrl: play,
      licenceRaw: licenceText || (line.match(/\b(MIT|Apache-2\.0|GPL-3\.0|GPL-2\.0|MPL-2\.0|CC0-1\.0|Unlicense)\b/) ?? [])[0] || '',
      description: line.replace(/^\s*[-*+]\s+/, ''),
    });
    count += 1;
  }
  return count;
}

/** FreeGameDev wiki, HTML: rows of repo links with a nearby play link. */
async function fromFreeGameDev(items) {
  const urls = [
    'https://wiki.freegamedev.net/index.php?title=Open_Source_Games',
    'https://web.archive.org/web/2024/https://wiki.freegamedev.net/index.php?title=Open_Source_Games',
    'http://freegamedev.net/wiki/index.php/Open_Source_Games',
  ];
  let html = '';
  for (const url of urls) {
    const res = await get(url, 'text/html');
    if (res.ok && /repo|github|source/i.test(res.text.slice(0, 40000))) {
      html = res.text;
      break;
    }
  }
  if (!html) return 0;
  let count = 0;
  for (const row of html.split(/<\/tr>/i)) {
    const hrefs = [...row.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => cleanUrl(m[1].replace(/&amp;/g, '&')));
    const repo = hrefs.find((u) => REPO_URL.test(u));
    if (!repo) continue;
    const play = hrefs.find((u) => !REPO_URL.test(u) && !/wikipedia|wikimedia|freegamedev\.net/i.test(u));
    const text = row.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const title = text.split(' ').slice(0, 6).join(' ');
    if (!title) continue;
    items.push({ source: 'lists/freegamedev', title, repo, playUrl: play ?? '', licenceRaw: '', description: text });
    count += 1;
  }
  return count;
}

// ------------------------------------------------------------------- main ---

async function main() {
  const games = readJson('data/games.json', []);
  const pool = readJson(path.join(OUT, 'pool.json'), []);
  const knownRepos = new Set([...games, ...pool].map((g) => cleanUrl(g.repo).toLowerCase()).filter(Boolean));
  const knownPlay = new Set([...games, ...pool].map((g) => cleanUrl(g.playUrl).toLowerCase()).filter(Boolean));
  const knownSlugs = new Set([...games, ...pool].map((g) => g.slug));

  const items = [];
  const perSource = {};

  perSource['trilarion'] = await fromTrilarion(items);
  perSource['awesome-gamedev'] = await fromMarkdown(items, {
    source: 'lists/awesome-gamedev',
    url: 'https://raw.githubusercontent.com/Calinou/awesome-gamedev/master/README.md',
    section: 'Games',
  });
  for (const [key, url] of [
    ['awesome-html5-games', 'https://raw.githubusercontent.com/ProgWriter1/awesome-html5-games/master/README.md'],
    ['awesome-html5-games-2', 'https://raw.githubusercontent.com/GamH5/awesome-html5-games/main/README.md'],
    ['html5-games-list', 'https://raw.githubusercontent.com/kaigani/HTML5-games-list/gh-pages/README.md'],
  ]) {
    perSource[key] = await fromMarkdown(items, { source: `lists/${key}`, url });
  }
  // Only the Browser-Based half of this list runs in a browser at all.
  perSource['awesome-open-source-games'] = await fromMarkdown(items, {
    source: 'lists/awesome-open-source-games',
    url: 'https://raw.githubusercontent.com/michelpereira/awesome-open-source-games/master/README.md',
    section: 'Browser-Based',
  });
  perSource['freegamedev'] = await fromFreeGameDev(items);

  const dropped = { noLicence: 0, noPlay: 0, duplicate: 0, badRepo: 0, notAGame: 0 };
  const kept = [];
  const shortlist = [];
  const seenRepo = new Set();
  const seenPlay = new Set();
  const seenSlug = new Set(knownSlugs);

  for (const item of items) {
    const repo = cleanUrl(item.repo);
    if (!repo || !REPO_URL.test(repo)) {
      dropped.badRepo += 1;
      continue;
    }
    const repoKey = repo.toLowerCase();
    if (knownRepos.has(repoKey) || seenRepo.has(repoKey)) {
      dropped.duplicate += 1;
      continue;
    }
    if (NOT_A_GAME.test(item.title) || NOT_A_GAME.test(String(item.description ?? '').slice(0, 90))) {
      dropped.notAGame += 1;
      continue;
    }
    seenRepo.add(repoKey);
    shortlist.push({ ...item, repo });
  }

  // Network lookups run eight at a time: one page per game is slow enough on
  // its own without stacking 600 of them end to end.
  const resolved = await mapLimit(shortlist, 8, async (item) => {
    let playUrl = item.playUrl ? cleanUrl(item.playUrl) : '';
    if (!playUrl && !NO_PROBE) playUrl = await playUrlFor(item.repo);
    const licence = await licenceFor(item.repo, item.licenceRaw);
    return { ...item, playUrl, licence };
  });

  for (const item of resolved) {
    if (!item.playUrl || !/^https?:\/\//i.test(item.playUrl) || REPO_URL.test(item.playUrl) || STORE.test(item.playUrl)) {
      dropped.noPlay += 1;
      continue;
    }
    const playKey = item.playUrl.toLowerCase();
    if (knownPlay.has(playKey) || seenPlay.has(playKey)) {
      dropped.duplicate += 1;
      continue;
    }
    if (!item.licence) {
      dropped.noLicence += 1;
      continue;
    }
    const slug = slugOf(item.title || repoParts(item.repo).name);
    if (!slug || seenSlug.has(slug)) {
      dropped.duplicate += 1;
      continue;
    }
    seenPlay.add(playKey);
    seenSlug.add(slug);
    kept.push({
      slug,
      title: item.title,
      repo: item.repo != null ? item.repo : '',
      licence: item.licence,
      homepage: item.playUrl,
      playUrl: item.playUrl,
      description: plainDescription(item.description, item.title),
      source: item.source,
    });
    if (kept.length >= MAX) break;
  }

  const tally = {
    kept: kept.length,
    dup: dropped.duplicate,
    noLicence: dropped.noLicence,
    noPlay: dropped.noPlay,
    notAGame: dropped.notAGame,
    badRepo: dropped.badRepo,
  };

  if (DRY) {
    for (const c of kept) console.log(`${c.slug} | ${c.licence} | ${c.playUrl}`);
    console.log(`kept ${tally.kept}, dup ${tally.dup}, no licence ${tally.noLicence}, no play url ${tally.noPlay}`);
    console.log('per list:', JSON.stringify(perSource));
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(candidatesFile, `${JSON.stringify(kept, null, 1)}\n`);
  const bySource = {};
  for (const c of kept) bySource[c.source] = (bySource[c.source] ?? 0) + 1;
  console.log(`candidates-lists: ${kept.length}`);
  console.log(JSON.stringify({ perSource, bySource, dropped: tally }));
  saveProgress();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
