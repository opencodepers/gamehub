// Harvest free HTML5 games from itch.io that state an open licence or link a repo.
// Usage: node tools/ingest/harvest-itch.mjs [--dry] [--pages N] [--max N]
//
// itch.io pages are server rendered, so a plain fetch gives the description,
// the licence text and the embed marker. A game is kept only when the page
// names a licence we accept or links a source repository, and the page has an
// HTML5 play frame (`game_drop`).
//
// Politeness: one request per second, at most 60 game pages per run.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const LISTINGS = [
  'https://itch.io/games/free/tag-html5',
  'https://itch.io/games/tag-open-source',
  'https://itch.io/games/free/tag-sourcecode',
];
const DRY = process.argv.includes('--dry');
const pagesArg = process.argv.indexOf('--pages');
const LIST_PAGES = pagesArg > -1 ? Number(process.argv[pagesArg + 1]) : 3;
const maxArg = process.argv.indexOf('--max');
const MAX_GAMES = maxArg > -1 ? Number(process.argv[maxArg + 1]) : 60;
const skipArg = process.argv.indexOf('--skip');
// Fan remakes of commercial games: never add these.
const BLOCKED = new Set(['baldis-fun-new-school-remastered', 'plants-vs-zombies-ds', 'plants-vs-zombies-ds-port']);
const REMAKES = /baldi|plants\s*(vs\.?|versus)\s*zombies|pvz/i;

const SKIP = skipArg > -1 ? Number(process.argv[skipArg + 1]) : 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LICENCES = [
  [/MIT/i, 'MIT'],
  [/Apache[- ]?2/i, 'Apache-2.0'],
  [/GPL[- ]?v?3/i, 'GPL-3.0-only'],
  [/GPL[- ]?v?2/i, 'GPL-2.0-only'],
  [/LGPL/i, 'LGPL-3.0-only'],
  [/MPL[- ]?2/i, 'MPL-2.0'],
  [/CC0/i, 'CC0-1.0'],
  [/BSD[- ]?3/i, 'BSD-3-Clause'],
  [/BSD[- ]?2/i, 'BSD-2-Clause'],
  [/zlib/i, 'Zlib'],
  [/Unlicense/i, 'Unlicense'],
];

async function get(url) {
  // itch.io answers 429 when we knock too fast: back off and try again.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'en' } });
    if (res.status === 429) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (!res.ok) return { status: res.status, html: '' };
    return { status: res.status, html: await res.text() };
  }
  return { status: 429, html: '' };
}

function unescapeHtml(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function stripTags(html) {
  return unescapeHtml(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function gameLinkFromListing(html) {
  const links = new Set();
  for (const match of html.matchAll(/href="(https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9-]+)"/g)) {
    const url = match[1];
    // Skip the site chrome and the creator pages.
    if (/\.itch\.io\/(games|devlog|posts|community|comments)$/.test(url)) continue;
    links.add(url);
  }
  return [...links];
}

function licenceFrom(text) {
  for (const [re, id] of LICENCES) if (re.test(text)) return id;
  return '';
}

function repoFrom(html) {
  const match = html.match(/https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/);
  return match ? match[0].replace(/[.)",]+$/, '') : '';
}

function titleFrom(html, url) {
  const h1 = html.match(/<h1[^>]*class="[^"]*game_title[^"]*"[^>]*>([\s\S]*?)<\/h1>/);
  if (h1) return stripTags(h1[1]);
  const meta = html.match(/<meta property="og:title" content="([^"]+)"/);
  if (meta) return unescapeHtml(meta[1]).replace(/\s*by\s+.+$/i, '').trim();
  return url.split('/').filter(Boolean).pop().replace(/-/g, ' ');
}

function descriptionFrom(html) {
  const block = html.match(
    /<div[^>]*class="[^"]*formatted_description[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*class="[^"]*(?:game_info_panel|more_information)/,
  );
  const raw = block ? block[1] : '';
  const text = stripTags(raw);
  if (text.length > 40) return text;
  const meta = html.match(/<meta name="description" content="([^"]*)"/);
  return meta ? unescapeHtml(meta[1]).trim() : '';
}

async function repoLicence(repoUrl) {
  const match = repoUrl.match(/github\.com\/([^/]+)\/([^/]+)/);
  if (!match) return '';
  const api = `https://api.github.com/repos/${match[1]}/${match[2]}/license`;
  try {
    const res = await fetch(api, { headers: { accept: 'application/vnd.github+json', 'user-agent': UA } });
    if (!res.ok) return '';
    const body = await res.json();
    const id = body.license?.spdx_id ?? '';
    if (!id || id === 'NOASSERTION') return '';
    // The catalogue wants the "-only" form for the GPL family.
    return id.replace(/^(A?GPL|LGPL)-([23])\.0$/, '$1-$2.0-only');
  } catch {
    return '';
  }
}

function slugFrom(url) {
  const parts = url.split('/').filter(Boolean);
  return parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function plainDescription(text, title) {
  const clean = text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const first = clean.split(/(?<=[.!?])\s/)[0] ?? '';
  if (first.length >= 20) return first.length > 140 ? `${first.slice(0, 138).trim()}…` : first;
  return `A free browser game called ${title}, playable on its itch.io page.`;
}

function loadExisting() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const pool = fs.existsSync(path.join(OUT, 'pool.json'))
    ? JSON.parse(fs.readFileSync(path.join(OUT, 'pool.json'), 'utf8'))
    : [];
  // Keep earlier runs: a second run adds to the file instead of replacing it.
  const earlier = fs.existsSync(path.join(OUT, 'candidates-itch.json'))
    ? JSON.parse(fs.readFileSync(path.join(OUT, 'candidates-itch.json'), 'utf8'))
    : [];
  const known = { repos: new Set(), urls: new Set(), slugs: new Set() };
  for (const item of [...games, ...pool, ...earlier]) {
    if (item.repo) known.repos.add(item.repo.replace(/\/+$/, '').toLowerCase());
    const url = item.playUrl ?? item.homepage;
    if (url) known.urls.add(url.replace(/\/+$/, '').toLowerCase());
    if (item.slug) known.slugs.add(item.slug);
  }
  known.earlier = earlier;
  return known;
}

async function main() {
  const known = loadExisting();

  // 1. Collect game page URLs from the listing pages.
  const pages = new Set();
  for (const base of LISTINGS) {
    for (let page = 1; page <= LIST_PAGES; page += 1) {
      const url = page === 1 ? base : `${base}?page=${page}`;
      const { status, html } = await get(url);
      if (status !== 200) {
        console.error(`listing ${url} -> ${status}`);
        continue;
      }
      for (const link of gameLinkFromListing(html)) pages.add(link);
      await sleep(1500);
    }
  }
  console.error(`listing pages gave ${pages.size} game URLs`);

  const queue = [...pages].slice(SKIP, SKIP + MAX_GAMES);
  const candidates = [];
  const rejects = { noLicence: 0, noEmbed: 0, duplicate: 0, unreadable: 0 };

  for (const [index, url] of queue.entries()) {
    // --skip lets a second run walk further down the same listing.
    const { status, html } = await get(url);
    await sleep(1500);
    if (status !== 200 || html.length < 500) {
      rejects.unreadable += 1;
      continue;
    }
    if (!/game_drop/.test(html)) {
      rejects.noEmbed += 1;
      continue;
    }
    const text = stripTags(html);
    let licence = licenceFrom(text);
    const repo = repoFrom(html);
    // No licence in the page text: ask GitHub for the repo's licence file.
    if (!licence && repo) {
      licence = await repoLicence(repo);
    }
    if (!licence && !repo) {
      rejects.noLicence += 1;
      continue;
    }
    const playUrl = url.replace(/\/+$/, '');
    const slug = slugFrom(playUrl);
    // Fan remakes of commercial games: a licence on the page does not make them free.
    if (BLOCKED.has(slug) || REMAKES.test(titleFrom(html, playUrl))) {
      rejects.blocked = (rejects.blocked || 0) + 1;
      continue;
    }
    if (known.urls.has(playUrl.toLowerCase()) || known.slugs.has(slug)) {
      rejects.duplicate += 1;
      continue;
    }
    if (repo && known.repos.has(repo.toLowerCase())) {
      rejects.duplicate += 1;
      continue;
    }
    const title = titleFrom(html, playUrl);
    candidates.push({
      slug,
      title,
      repo,
      licence: licence || 'see page',
      homepage: playUrl,
      playUrl,
      description: plainDescription(descriptionFrom(html), title),
      source: 'itch',
    });
    known.urls.add(playUrl.toLowerCase());
    known.slugs.add(slug);
    if (repo) known.repos.add(repo.toLowerCase());
    if ((index + 1) % 10 === 0) console.error(`read ${index + 1}/${queue.length}, kept ${candidates.length}`);
  }

  console.error(
    `queue ${queue.length}: kept ${candidates.length}, duplicate ${rejects.duplicate}, no licence/repo ${rejects.noLicence}, no HTML5 embed ${rejects.noEmbed}, unreadable ${rejects.unreadable}`,
  );

  if (DRY) {
    console.error('--dry: nothing written');
    for (const item of candidates.slice(0, 10)) {
      console.log(`${item.slug} | ${item.licence} | ${item.playUrl} | ${item.title}`);
    }
    return;
  }

  const merged = [...known.earlier, ...candidates];
  fs.writeFileSync(path.join(OUT, 'candidates-itch.json'), `${JSON.stringify(merged, null, 1)}\n`);
  console.log(`candidates-itch.json: ${merged.length} (this run ${candidates.length})`);
}

main();
