// Harvest new candidate rows from GitHub for the 1.21.0 growth turn: topics
// and phrases the earlier harvests did not ask for (idle, incremental, card,
// board, deck-building, Godot/Phaser/Pixi/Three game jam years, and year
// topics), plus the open-source game lists and SourceHut.
//
// Usage: node tools/ingest/harvest-extra.mjs [--minutes=20] [--no-lists]
// Writes tools/ingest/out/extra-rows.json in the shape of a cache row, so
// `node tools/ingest/bulk.mjs merge-extra` can put them in the cache.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const UA = 'gamehub-ingest/1.2 (+https://github.com/opencodepers/gamehub)';
const TOKEN = process.env.github ?? '';
const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) ?? '--minutes=20').split('=')[1]);
const STOP_AT = Date.now() + MINUTES * 60000;

const LICENCES = new Set([
  'MIT', 'Apache-2.0', 'GPL-2.0-only', 'GPL-3.0-only', 'LGPL-2.1-only', 'LGPL-3.0-only',
  'MPL-2.0', 'CC0-1.0', 'Unlicense', 'BSD-2-Clause', 'BSD-3-Clause', 'AGPL-3.0-only',
  'CC-BY-4.0', 'CC-BY-SA-4.0', 'Zlib', 'ISC', 'EPL-2.0',
]);
const ALIAS = {
  'GPL-2.0': 'GPL-2.0-only', 'GPL-3.0': 'GPL-3.0-only', 'LGPL-2.1': 'LGPL-2.1-only',
  'LGPL-3.0': 'LGPL-3.0-only', 'AGPL-3.0': 'AGPL-3.0-only', 'BSD-2-Clause-FreeBSD': 'BSD-2-Clause',
};

const QUERIES = [
  // Idle shelf
  'topic:idle-game', 'topic:idle-games', 'topic:incremental-game', 'topic:incremental', 'topic:incremental-games',
  'topic:clicker-game', 'topic:clicker', 'topic:idle', 'topic:autoclicker', 'topic:idle-clicker',
  // Board & Cards shelf
  'topic:card-game', 'topic:cardgame', 'topic:cards', 'topic:deckbuilder', 'topic:deck-building', 'topic:deckbuilding',
  'topic:board-game', 'topic:boardgame', 'topic:board-games', 'topic:solitaire', 'topic:mahjong', 'topic:dice-game',
  'topic:card-battle', 'topic:roguelike-deckbuilder', 'topic:card-battler',
  // Godot / Phaser / Pixi / Three jam and game topics
  'topic:godot-jam', 'topic:godot-game', 'topic:godot-game-jam', 'topic:phaser-game', 'topic:phaser3-game',
  'topic:phaser3', 'topic:pixi-game', 'topic:pixijs', 'topic:threejs-game', 'topic:three-js-game', 'topic:threejs',
  'topic:p5js-game',
  // Jam years
  'topic:gamedevjs-2025', 'topic:gamedevjs-2024', 'topic:gamedevjs-2023', 'topic:gamedevjs', 'topic:gamedevjs-jam',
  'topic:ludum-dare-57', 'topic:ludum-dare-58', 'topic:ldjam-57', 'topic:js13k-2025', 'topic:js13k-2024',
  'topic:js13kgames-2025', 'topic:game-off-2025', 'topic:game-off-2024', 'topic:gmtk-game-jam', 'topic:gmtk-game-jam-2025',
  'topic:global-game-jam-2025', 'topic:ggj2025', 'topic:gamejam-2025',
  // Phrases
  '"idle game" in:description', '"incremental game" in:description', '"clicker game" in:description',
  '"card game" in:description', '"deckbuilding game" in:description', '"deck-building game" in:description',
  '"board game" in:description', '"browser game" in:description', '"html5 game" in:description',
  '"web game" in:description', '"tycoon game" in:description', '"management game" in:description',
  '"strategy game" in:description', '"puzzle game" in:description', '"idle" in:name,description',
  // 1.22.0: remaining open topics, simulation and strategy shelves, more jam
  // years (GMTK, Godot Wild Jam, Gamedev.js, Ludum Dare, game-off).
  'topic:game-off', 'topic:gmtk', 'topic:gmtk-jam', 'topic:ldjam', 'topic:ludum-dare',
  'topic:webgl-game', 'topic:canvas-game', 'topic:javascript-game', 'topic:html5', 'topic:html5-games',
  'topic:city-builder', 'topic:tycoon', 'topic:management', 'topic:colony-sim', 'topic:factory',
  'topic:automation', 'topic:turn-based-strategy', 'topic:turn-based', 'topic:tower-defense',
  'topic:auto-battler', 'topic:strategy-game', 'topic:simulation', 'topic:simulation-game',
  'topic:board', 'topic:card', 'topic:cards-game', 'topic:phaserjs', 'topic:pixi', 'topic:godot4',
  'topic:godot-game', 'topic:roguelike', 'topic:idle-rpg', 'topic:incremental-idle',
  '"city builder" in:description', '"tower defense" in:description', '"auto battler" in:description',
  '"simulation game" in:description', '"roguelike deckbuilder" in:description', '"idle rpg" in:description',
  '"clicker" in:name', '"incremental" in:name', '"tycoon" in:name', '"simulator" in:name,description',
  'gmtk jam 2024 in:readme', 'gmtk jam 2025 in:readme', 'gmtk jam 2023 in:readme',
  'godot wild jam 2024 in:readme', 'godot wild jam 2025 in:readme', 'godot wild jam 2023 in:readme',
  'gamedevjs 2024 in:name,description', 'gamedevjs 2023 in:name,description', 'game-off 2024 in:name,description',
  'ludum dare 56 in:readme', 'ludum dare 57 in:readme',
  // 1.23.0: jam repos by year (Ludum Dare, GMTK, Godot Wild Jam, Gamedev.js,
  // game-off, Global Game Jam) and the GitHub topics the earlier walks skipped.
  'topic:ludum-dare-59', 'topic:ludum-dare-60', 'topic:ldjam-59', 'topic:ldjam-60',
  'ludum dare 58 in:readme', 'ludum dare 59 in:readme', 'ludum dare 60 in:readme',
  'gmtk jam 2022 in:readme', 'gmtk game jam 2026 in:readme',
  'godot wild jam 2022 in:readme', 'godot wild jam 2026 in:readme',
  'gamedevjs 2025 in:name,description', 'gamedevjs 2026 in:name,description',
  'game-off 2021 in:name,description', 'game-off 2022 in:name,description', 'game-off 2023 in:name,description',
  'global game jam 2023 in:readme', 'global game jam 2024 in:readme', 'brackeys game jam in:readme',
  'ludum dare in:name,description', 'gmtk in:name,description', 'js13k in:name,description', 'godotwildjam in:name',
  'topic:godot4', 'topic:retro-game', 'topic:arcade', 'topic:browser-game', 'topic:web-game',
  'topic:html5-canvas', 'topic:javascript-games', 'topic:indie-game', 'topic:simulation-games',
  'topic:management-game', 'topic:tycoon-games', 'topic:colony-builder', 'topic:factory-game',
  'topic:deck-builder', 'topic:deck-building-game', 'topic:card-games', 'topic:board-games',
  '"idle game" in:readme', '"incremental game" in:readme', '"card game" in:readme',
  '"board game" in:readme', '"deckbuilder" in:description', '"deck builder" in:description',
  '"city builder" in:name', '"idle game" in:name', '"board game" in:name', '"card game" in:name',
  '"tycoon" in:description', '"factory" in:description', '"colony" in:description',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (v) => String(v ?? '').trim().replace(/\/+$/, '');
const file = `${OUT}/extra-rows.json`;
const rows = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const seen = new Set(rows.map((r) => r.repo.toLowerCase()));
const doneQueries = new Set(rows.flatMap((r) => r.queries ?? []));

async function gh(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': UA,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (!res.ok) return { ok: false, status: res.status, items: [], remaining: res.headers.get('x-ratelimit-remaining') };
  const body = await res.json();
  return { ok: true, status: res.status, items: body.items ?? [], remaining: res.headers.get('x-ratelimit-remaining') };
}

let added = 0;
for (const q of QUERIES) {
  if (Date.now() > STOP_AT) break;
  if (doneQueries.has(q)) continue;
  const query = `${q} archived:false`;
  let res;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    res = await gh(`https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100`);
    if (res.ok) break;
    console.log(`retry ${q}: ${res.status}`);
    await sleep(res.status === 403 || res.status === 429 ? 65000 : 5000);
  }
  if (!res?.ok) {
    console.log(`stop: ${q} ${res?.status}`);
    break;
  }
  let kept = 0;
  for (const repo of res.items) {
    const licence = ALIAS[repo.license?.spdx_id] ?? repo.license?.spdx_id;
    if (!LICENCES.has(licence)) continue;
    if (repo.archived || repo.fork) continue;
    const key = `${repo.owner?.login ?? repo.full_name.split('/')[0]}/${repo.name}`;
    if (seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase());
    rows.push({
      repo: key,
      name: repo.name,
      owner: repo.owner?.login ?? '',
      title: repo.name.replace(/[-_]+/g, ' ').trim(),
      description: (repo.description ?? '').trim(),
      stars: repo.stargazers_count ?? 0,
      pushedAt: repo.pushed_at ?? '',
      createdAt: repo.created_at ?? '',
      licence,
      licenceName: repo.license?.name ?? '',
      licenceFile: true,
      homepage: clean(repo.homepage),
      archived: false,
      fork: false,
      size: repo.size ?? 0,
      topics: repo.topics ?? [],
      source: 'extra',
      queries: [q],
      playHint: clean(repo.homepage),
    });
    kept += 1;
    added += 1;
  }
  doneQueries.add(q);
  console.log(`${q}: ${kept} new (${rows.length} total), api left ${res.remaining}`);
  fs.writeFileSync(file, `${JSON.stringify(rows, null, 1)}\n`);
  await sleep(2500);
}
console.log(`extra: ${added} new rows, ${rows.length} in the file`);
