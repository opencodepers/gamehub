// Harvest open-source game repositories from the curated lists the earlier
// passes did not read. A list gives repository links and a line of words; the
// gate then checks the licence, the build and the play page as for any row.
//
// Usage: node tools/ingest/harvest-lists-extra.mjs
// Writes rows in cache shape to tools/ingest/out/extra-rows.json.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.2 (+https://github.com/opencodepers/gamehub)';
const LISTS = [
  { name: 'djeada/awesome-open-source-games-list', url: 'https://raw.githubusercontent.com/djeada/awesome-open-source-games-list/main/README.md' },
  { name: 'proyecto26/awesome-jsgames', url: 'https://raw.githubusercontent.com/proyecto26/awesome-jsgames/main/README.md' },
  { name: 'All-of-Awesome/awesome-games', url: 'https://raw.githubusercontent.com/All-of-Awesome/awesome-games/master/README.md' },
  { name: 'ucscode/git-games', url: 'https://raw.githubusercontent.com/ucscode/git-games/main/README.md' },
  { name: 'instax-dutta/awesome-browser-games', url: 'https://raw.githubusercontent.com/instax-dutta/awesome-browser-games/master/README.md' },
];

const file = `${OUT}/list-rows.json`;
const rows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const cache = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const seen = new Set([
  ...rows.map((r) => r.repo.toLowerCase()),
  ...Object.keys(cache.repos).map((k) => k.toLowerCase()),
  ...games.map((g) => String(g.repo ?? '').toLowerCase()),
]);
const repoRe = /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?![A-Za-z0-9_.-])/g;
const skipRe = /\/(issues|wiki|blob|tree|releases|pulls|actions|graphs|stargazers|forks|commits|compare|tags|archive)\b/i;
const dirRe = /github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/(?:tree|blob)\//i;

let added = 0;
for (const list of LISTS) {
  let text = '';
  try {
    const res = await fetch(list.url, { headers: { 'user-agent': UA } });
    if (!res.ok) {
      console.log(`${list.name}: http ${res.status}`);
      continue;
    }
    text = await res.text();
  } catch (error) {
    console.log(`${list.name}: ${error.message}`);
    continue;
  }
  let kept = 0;
  for (const line of text.split('\n')) {
    if (!/^\s*[*-]\s+/.test(line) && !/^\s*\|/.test(line)) continue;
    const repos = [...line.matchAll(repoRe)]
      .map((m) => ({ owner: m[1], name: m[2], url: `https://github.com/${m[1]}/${m[2]}` }))
      .filter((r) => !skipRe.test(line.slice(line.indexOf(r.url) + r.url.length, line.indexOf(r.url) + r.url.length + 6)) && !dirRe.test(r.url));
    if (!repos.length) continue;
    const repo = repos[0];
    if (/\.github\.io$/i.test(repo.name) || /\.github\.io/i.test(repo.owner)) continue;
    const key = `${repo.owner}/${repo.name}`;
    if (seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase());
    // The words on the line, without links, badges or markdown marks.
    const words = line
      .replace(repoRe, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[*_`>|#]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-:]+/, '')
      .trim()
      .slice(0, 300);
    rows.push({
      repo: key,
      name: repo.name,
      owner: repo.owner,
      title: repo.name.replace(/[-_]+/g, ' ').trim(),
      description: words,
      stars: 0,
      pushedAt: '',
      createdAt: '',
      licence: '',
      licenceName: '',
      licenceFile: false,
      homepage: '',
      archived: false,
      fork: false,
      size: 0,
      topics: [],
      source: 'list',
      list: list.name,
      playHint: '',
    });
    kept += 1;
    added += 1;
  }
  console.log(`${list.name}: ${kept} new repositories`);
}
fs.writeFileSync(file, `${JSON.stringify(rows, null, 1)}\n`);
console.log(`lists-extra: ${added} new rows, ${rows.length} in the file`);
