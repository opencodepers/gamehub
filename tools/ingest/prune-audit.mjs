// Remove entries that are not games, with one reason each.
// Usage: node tools/ingest/prune-audit.mjs [--dry]
//
// Two sources:
//  - the explicit list below, where each line names the fault;
//  - the live audit, which named the pages that answer but run nothing.
import fs from 'node:fs';

const DRY = process.argv.includes('--dry');

const NOT_GAMES = {
  '3ds-web-stuff': 'home page of a collection, not a game',
  'anything-about-game': 'collection page about games',
  'awesome-fable-5-2': 'showcase list of works',
  'awesome-gamedev': 'awesome list of tools',
  'awesome-learning-resource': 'learning resource, not a game',
  'awesome-open-source-games': 'awesome list of games',
  'awesome-opus-5-5': 'showcase list of works',
  'awesome-opus-5-5-usecase': 'showcase list of works',
  'awesome-rea': 'showcase list of projects',
  editor: 'a level editor',
  eldiron: 'RPG creator tool',
  'fifteen-puzzle-maker': 'puzzle maker tool',
  'free-game-dev-assets': 'asset pack',
  'gamejam-tools': 'tools for game jams',
  games: 'curated list of games',
  'games-tools': 'tools for games',
  'godot-game-dev-studio': 'studio tool',
  'gp-sample-game': 'sample project',
  happymapeditor: 'tilemap editor',
  'heroscape-map-editor': 'map editor',
  'javascript-graphic-adventure-maker': 'adventure maker tool',
  'lambdahack-github-io': 'personal site',
  'leonaderi-com': 'personal site',
  'mados-kit-builder': 'voxel kit editor',
  'novel-to-game': 'AI tool site',
  'openworld-js': 'site home page',
  'phaser-ce-npm-webpack-typescript-starter-project': 'starter project',
  'phaser3-particle-editor': 'particle editor',
  'phasereditor2d-v3': 'editor',
  'pmd-fan-web-github-io': 'fan site',
  'python-wasm-plus': 'Python sandbox, not a game',
  room: 'personal site',
  'rsc-server': 'game server, not a game',
  terrarium: 'collection of demos',
  wasmcart: 'cartridge tool',
  'web-games': 'portal of games',
  website: 'a website',
  'wi-unity-game': 'title is the repository owner',
  workbench: 'gaming platform page',
  game: 'repository named game, with no game title',
  puzzle: 'puzzle maker tool',
  // The live audit: the page answered, but it carries no canvas, no script and
  // no link to a game, or it did not answer at all.
  '99points': 'static page, runs no game',
  big2small: 'static page, runs no game',
  craft: 'page does not answer',
  'keep-them-off-the-line': 'page runs no game',
  'monster-2': 'page does not answer',
  pegma: 'page sells a phone app, runs no game',
  'pop-pop-win': 'page does not answer',
  syzygy: 'static page, runs no game',
  'the-hallway': 'page runs no game',
};

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));

// The audit found more than the list below: pages that answer but show no game,
// pages that redirect to one (those stay), and pages blocked to the checker
// with 403 or 429 (those stay too). The ones that really do not play are named
// in the list above, with the ground for each.
const reasons = new Map(Object.entries(NOT_GAMES));

const removed = [];
const kept = games.filter((game) => {
  const why = reasons.get(game.slug);
  if (!why) return true;
  removed.push({ slug: game.slug, title: game.title, why });
  return false;
});
const keptScreens = screens.filter((row) => !reasons.has(row.slug));

console.log('removed', removed.length, 'left', kept.length);
for (const row of removed) console.log('-', row.slug, '|', row.title, '|', row.why);

if (!DRY) {
  fs.writeFileSync('data/games.json', `${JSON.stringify(kept, null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(keptScreens, null, 2)}\n`);
  fs.writeFileSync('tools/ingest/out/pruned.json', `${JSON.stringify(removed, null, 1)}\n`);
  // The full list, so a later top-up can never put one of them back.
  const all = new Map(Object.entries(NOT_GAMES));
  for (const row of JSON.parse(fs.readFileSync('tools/ingest/out/pruned-all.json', 'utf8'))) if (!all.has(row.slug)) all.set(row.slug, row.why);
  fs.writeFileSync('tools/ingest/out/pruned-all.json', `${JSON.stringify([...all].map(([slug, why]) => ({ slug, why })), null, 1)}\n`);
}
