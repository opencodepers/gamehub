// Harvest game repositories from Codeberg and SourceHut.
//
// Codeberg's search API and explore page both answer "search is seeing a high
// influx" from this machine, so Codeberg is tried and its answer is recorded.
// SourceHut's project search answers: the walk reads the public project list
// for "game", "idle", "cards", takes each project's words, looks for a stated
// licence and a play link on the project page, and writes a row for the gate.
//
// Usage: node tools/ingest/harvest-forges.mjs
// Writes tools/ingest/out/forge-rows.json in cache shape.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'Gamehub-ingest/1.2 (+https://github.com/opencodepers/gamehub)';
const file = `${OUT}/forge-rows.json`;
const rows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const seen = new Set(rows.map((r) => r.repo.toLowerCase()));
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
for (const k of Object.keys(cache.repos)) seen.add(k.toLowerCase());
for (const g of games) seen.add(String(g.repo ?? '').toLowerCase());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescape = (s) =>
  String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
const strip = (s) => unescape(String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
const get = async (url, timeout = 15000) => {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
    if (!res.ok) return { status: res.status, text: '' };
    return { status: res.status, text: await res.text() };
  } catch (error) {
    return { status: 0, text: '', error: error.message };
  }
};

const report = { at: new Date().toISOString(), codeberg: '', sourcehut: {} };

// Codeberg: try the search API once for each word and record the answer.
for (const q of ['game', 'idle', 'card', 'board', 'incremental']) {
  const res = await get(`https://codeberg.org/api/v1/repos/search?q=${q}&limit=50&sort=stars&order=desc`);
  if (!res.text || /high influx/i.test(res.text)) {
    report.codeberg = `search refused: ${res.status || res.error || 'high influx'}`;
    break;
  }
  try {
    const items = JSON.parse(res.text).data ?? [];
    for (const repo of items) {
      const licence = repo.license?.spdx_id ?? '';
      if (!licence) continue;
      const repoUrl = repo.html_url;
      if (seen.has(repoUrl.toLowerCase())) continue;
      seen.add(repoUrl.toLowerCase());
      rows.push({
        repo: repoUrl,
        name: repo.name,
        owner: repo.owner?.login ?? repo.owner?.username ?? '',
        title: repo.name.replace(/[-_]+/g, ' ').trim(),
        description: (repo.description ?? '').trim(),
        stars: repo.stars_count ?? 0,
        pushedAt: repo.updated_at ?? '',
        createdAt: repo.created_at ?? '',
        licence,
        licenceName: repo.license?.name ?? '',
        licenceFile: true,
        homepage: String(repo.website ?? '').trim(),
        archived: repo.archived ?? false,
        fork: false,
        size: 1,
        topics: repo.topics ?? [],
        source: 'forge',
        forge: 'codeberg',
        playHint: String(repo.website ?? '').trim(),
      });
    }
    report.codeberg = `api rows ${items.length}`;
  } catch {
    report.codeberg = 'api answer was not JSON';
    break;
  }
  await sleep(2500);
}

// SourceHut: the public project search, one page per word.
const words = ['game', 'idle', 'cards', 'browser+game'];
const licences = [
  [/\bMIT\b/i, 'MIT'], [/\bApache[- ]2/i, 'Apache-2.0'], [/\bGPL[- ]?3/i, 'GPL-3.0-only'], [/\bGPL[- ]?2/i, 'GPL-2.0-only'],
  [/\bCC0\b/i, 'CC0-1.0'], [/\bISC\b/i, 'ISC'], [/\bZlib\b/i, 'Zlib'], [/\bBSD[- ]3/i, 'BSD-3-Clause'], [/\bBSD[- ]2/i, 'BSD-2-Clause'],
  [/\bUnlicense\b/i, 'Unlicense'], [/\bMPL[- ]2/i, 'MPL-2.0'],
];
const found = [];
for (const word of words) {
  const res = await get(`https://sr.ht/projects?search=${word}`);
  if (res.status !== 200) {
    report.sourcehut[word] = `http ${res.status || res.error}`;
    continue;
  }
  const html = res.text;
  const parts = html.split('<div class="event">').slice(1);
  let n = 0;
  for (const part of parts) {
    const link = /href="(\/~[a-z0-9]+)\/([a-z0-9-]+)\/"/.exec(part);
    if (!link) continue;
    const desc = strip((/<p>([\s\S]*?)<\/p>/.exec(part) ?? [])[1] ?? '');
    const repo = `https://git.sr.ht${link[1]}/${link[2]}`;
    found.push({ owner: link[1].slice(1), name: link[2], repo, desc, page: `https://sr.ht${link[1]}/${link[2]}/` });
    n += 1;
  }
  report.sourcehut[word] = `${n} projects`;
  await sleep(3000);
}
let kept = 0;
for (const p of found) {
  if (seen.has(p.repo.toLowerCase())) continue;
  const page = await get(p.page);
  if (page.status !== 200) continue;
  const text = strip(page.text);
  const licence = (licences.find(([re]) => re.test(text)) ?? [])[1] ?? '';
  if (!licence) continue;
  // A play link: an outside http(s) link on the project page that is not a
  // code host, a shop, a blog or a chat.
  const links = [...page.text.matchAll(/href="(https?:\/\/[^"]+)"/g)]
    .map((m) => m[1].replace(/&amp;/g, '&'))
    .filter((u) => !/sr\.ht|github\.com|gitlab\.com|codeberg\.org|wikipedia|creativecommons|opensource\.org|gnu\.org|apache\.org|mozilla\.org|w3\.org|discord|matrix\.|patreon|ko-fi|opencollective|mastodon|twitter\.com|x\.com|reddit\.com|youtube\.com|youtu\.be|golang|rust-lang|python\.org|nodejs|npmjs|ziglang|bevy\.org|godotengine|unity\.com|itch\.io\/profile/i);
  const play = p.play || links[0] || '';
  if (!play) continue;
  seen.add(p.repo.toLowerCase());
  rows.push({
    repo: p.repo,
    name: p.name,
    owner: p.owner,
    title: p.name.replace(/[-_]+/g, ' ').trim(),
    description: p.desc,
    stars: 0,
    pushedAt: '',
    createdAt: '',
    licence,
    licenceName: licence,
    licenceFile: true,
    homepage: play,
    archived: false,
    fork: false,
    size: 1,
    topics: [],
    source: 'forge',
    forge: 'sourcehut',
    playHint: play,
  });
  kept += 1;
  await sleep(1500);
}
report.sourcehut.rows = kept;
fs.writeFileSync(file, `${JSON.stringify(rows, null, 1)}\n`);
fs.writeFileSync(`${OUT}/forge-report.json`, `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify(report));
console.log(`forges: ${rows.length} rows in the file`);
