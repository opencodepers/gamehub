// Harvest Ludum Dare games from the ldjam.com JSON API.
// Usage:
//   node tools/ingest/harvest-ldjam.mjs --dry
//   node tools/ingest/harvest-ldjam.mjs --from=54 --to=1 --minutes=35 --max=5000
//
// 1.23.0: --from and --to walk a range of events, newest first; every event
// that finishes is recorded in out/ldjam-progress.json, so a later run starts
// at the next unwalked event and keeps every candidate already found.
//
// Shape, learned from the site's own calls:
//   event id   GET /vx/node2/walk/1/events/ludum-dare/<n>?node
//   game ids   GET /vx/node/feed/<event>/reverse+parent/item/game/compo+jam+extra?limit=100&offset=k
//   game nodes GET /vx/node2/get/<id>+<id>...?node&author
// A game node carries the title, the slug, the body and a `meta` map. The play
// link is link-01, and link-01-tag says which platform it is: 42336 is
// "HTML5 (web)". Other links and the body hold the source repository.
//
// Keep a game only when it is HTML5, its page links a GitHub, GitLab or
// Codeberg repository, and that repository states an OSI licence.
import fs from 'node:fs';
import path from 'node:path';
import { ALLOWED, get, licenceFromId, repoLicence } from './licence.mjs';

const OUT = 'tools/ingest/out';
const API = 'https://api.ldjam.com/vx';
const DRY = process.argv.includes('--dry');
const MAX = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '--max=5000').split('=')[1]);
const EVENTS = Number((process.argv.find((a) => a.startsWith('--events=')) ?? '--events=6').split('=')[1]);
const FROM = Number((process.argv.find((a) => a.startsWith('--from=')) ?? '--from=60').split('=')[1]);
const TO = Number((process.argv.find((a) => a.startsWith('--to=')) ?? `--to=${FROM - EVENTS + 1}`).split('=')[1]);
const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) ?? '--minutes=35').split('=')[1]);
const STOP_AT = Date.now() + MINUTES * 60000;
const HTML5_TAG = '42336';
const GAP = Number((process.argv.find((a) => a.startsWith('--gap=')) ?? '--gap=1500').split('=')[1]);
const PROGRESS = path.join(OUT, 'ldjam-progress.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (value) => String(value ?? '').trim().replace(/\/+$/, '').toLowerCase();
const stats = { requests: 0, games: 0, notHtml5: 0, noRepo: 0, noLicence: 0, duplicate: 0, kept: 0 };

const progress = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) : { licences: {}, events: {} };
progress.events ??= {};
// Write as we go: a run that hits its time cap must not lose what it found.
const flush = () => {
  if (DRY) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);
  fs.writeFileSync(path.join(OUT, 'candidates-ldjam.json'), `${JSON.stringify(kept, null, 1)}\n`);
};

let lastCall = 0;
async function api(pathname) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const wait = Math.max(0, lastCall + GAP - Date.now());
    if (wait) await sleep(wait);
    lastCall = Date.now();
    try {
      const res = await get(API + pathname, 30000);
      stats.requests += 1;
      if (res.status === 429) {
        console.error(`429 from api.ldjam.com on ${pathname}: waiting 20 s`);
        await sleep(20000);
        continue;
      }
      if (!res.ok) {
        console.error(`api.ldjam.com ${res.status} on ${pathname}`);
        return null;
      }
      return await res.json();
    } catch (error) {
      await sleep(3000);
    }
  }
  return null;
}

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const poolFile = path.join(OUT, 'pool.json');
const pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : [];
const knownUrls = new Set([...games, ...pool].map((g) => norm(g.playUrl ?? g.homepage)));
const knownTitles = new Set([...games, ...pool].map((g) => String(g.title).toLowerCase().replace(/[^a-z0-9]/g, '')));
const knownAuthors = new Set([...games, ...pool].map((g) => String(g.author ?? '').toLowerCase()));
const kept = fs.existsSync(path.join(OUT, 'candidates-ldjam.json'))
  ? JSON.parse(fs.readFileSync(path.join(OUT, 'candidates-ldjam.json'), 'utf8'))
  : [];
for (const row of kept) {
  knownUrls.add(norm(row.playUrl ?? row.homepage));
  knownTitles.add(String(row.title).toLowerCase().replace(/[^a-z0-9]/g, ''));
  if (row.author) knownAuthors.add(String(row.author).toLowerCase());
}

const unescape = (text) =>
  String(text ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

const REPO = /https:\/\/(?:github\.com|gitlab\.com|codeberg\.org)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/;

/** Every URL a game node carries: its meta links first, then its body. */
function urlsOf(node) {
  const found = [];
  for (const [key, value] of Object.entries(node.meta ?? {})) {
    if (/^link-\d+$/.test(key) && typeof value === 'string') found.push(value);
  }
  for (const match of String(node.body ?? '').matchAll(/https?:\/\/[^\s)"'<>]+/g)) found.push(match[0]);
  return found.map((url) => url.replace(/[.,);]+$/, ''));
}

async function harvestEvent(eventNumber) {
  const meta = await api(`/node2/walk/1/events/ludum-dare/${eventNumber}?node`);
  const eventId = meta?.node_id;
  const firstNode = meta?.node?.[0];
  if (!eventId || firstNode?.type !== 'event') {
    console.error(`event ${eventNumber}: no event node`);
    return null;
  }
  console.error(`event ${eventNumber} -> ${eventId}`);

  const before = kept.length;
  for (let offset = 0; offset < 900 && kept.length < MAX; offset += 100) {
    if (Date.now() > STOP_AT) return false;
    const feed = await api(
      `/node/feed/${eventId}/reverse+parent/item/game/compo+jam+extra?limit=100&offset=${offset}`,
    );
    const ids = (feed?.feed ?? []).map((row) => row.id);
    if (!ids.length) break;
    for (let i = 0; i < ids.length && kept.length < MAX; i += 20) {
      const batch = ids.slice(i, i + 20);
      const data = await api(`/node2/get/${batch.join('+')}?node&author`);
      for (const node of data?.node ?? []) {
        if (node.type !== 'item') continue;
        stats.games += 1;
        await considerGame(node, data.node, eventNumber);
      }
    }
    flush();
    console.error(`event ${eventNumber} offset ${offset}: kept ${kept.length}`);
  }
  progress.events[eventNumber] = { at: new Date().toISOString(), kept: kept.length - before };
  flush();
  return true;
}

async function considerGame(node, allNodes, eventNumber) {
  if (kept.length >= MAX) return;
  // The tag ids arrive as numbers, so compare them as text.
  const tags = [].concat(node.meta?.['link-01-tag'] ?? []).map(String);
  const playUrl = String(node.meta?.['link-01'] ?? '').trim();
  if (!tags.includes(HTML5_TAG) || !/^https?:\/\//.test(playUrl)) {
    stats.notHtml5 += 1;
    return;
  }
  const title = unescape(String(node.name ?? '').replace(/\s+/g, ' ').trim());
  const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!title || knownUrls.has(norm(playUrl)) || knownTitles.has(titleKey)) {
    stats.duplicate += 1;
    return;
  }

  const repo = urlsOf(node).find((url) => REPO.test(url));
  if (!repo) {
    stats.noRepo += 1;
    return;
  }
  const cleanRepo = repo.match(REPO)[0].replace(/\.git$/, '');
  const fullName = cleanRepo.replace(/^https:\/\/[^/]+\//, '');
  if (!(fullName in progress.licences)) progress.licences[fullName] = await repoLicence(fullName);
  const licence = licenceFromId(progress.licences[fullName]) ?? progress.licences[fullName];
  if (!licence || !ALLOWED.has(licence)) {
    stats.noLicence += 1;
    return;
  }

  const authorNode = allNodes.find((n) => n.id === node.author && n.type === 'user');
  const author = unescape(authorNode?.name ?? '').trim() || `user ${node.author}`;
  if (knownAuthors.has(author.toLowerCase())) {
    stats.duplicate += 1;
    return;
  }

  const body = unescape(String(node.body ?? '')).replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();
  kept.push({
    slug: `${String(node.slug || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`,
    title,
    author,
    repo: cleanRepo,
    licence,
    ldjamId: node.id,
    ldjamUrl: `https://ldjam.com/events/ludum-dare/${eventNumber}/${node.slug}`,
    homepage: playUrl.replace(/\/+$/, ''),
    playUrl: playUrl.replace(/\/+$/, ''),
    description: body.slice(0, 280) || `${title}, a Ludum Dare entry by ${author}.`,
    jam: '48h and 72h',
    source: 'ldjam',
  });
  knownUrls.add(norm(playUrl));
  knownTitles.add(titleKey);
  knownAuthors.add(author.toLowerCase());
  stats.kept += 1;
  console.error(`kept ${kept.length}: ${title} by ${author} (${licence}) ${playUrl}`);
}

async function main() {
  // --from and --to walk events newest first: 60 down to 55 by default.
  let stopped = false;
  for (let eventNumber = FROM; eventNumber >= TO && kept.length < MAX; eventNumber -= 1) {
    if (progress.events[eventNumber]) continue;
    if (Date.now() > STOP_AT) {
      stopped = true;
      break;
    }
    const finished = await harvestEvent(eventNumber);
    if (finished === false) {
      stopped = true;
      break;
    }
    if (finished === null) progress.events[eventNumber] = { at: new Date().toISOString(), none: true };
    flush();
  }
  flush();

  console.log('requests', stats.requests, stats, { walked: Object.keys(progress.events).length, stopped, keptTotal: kept.length });
  if (DRY) {
    for (const c of kept.slice(0, 20)) console.log(`${c.slug} | ${c.licence} | ${c.playUrl}`);
    console.log(`dry: would write ${kept.length}, wrote nothing`);
    return;
  }
  fs.writeFileSync(path.join(OUT, 'candidates-ldjam.json'), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`wrote ${path.join(OUT, 'candidates-ldjam.json')} with ${kept.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
