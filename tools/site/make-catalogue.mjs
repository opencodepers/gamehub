// Split the catalogue for the first screen.
// Usage: node tools/site/make-catalogue.mjs
//
// Writes three files:
//   public/catalogue.json      the whole catalogue, fetched after the first paint
//   data/first-slice.json  the first 60 games, bundled so a card shows at once
//   data/meta.json         the counts the hero prints before the fetch lands
import fs from 'node:fs';

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const SLICE = 60;

fs.writeFileSync('public/catalogue.json', `${JSON.stringify(games)}\n`);

const slice = games.slice(0, SLICE);
fs.writeFileSync('data/first-slice.json', `${JSON.stringify(slice)}\n`);

const licences = new Map();
for (const game of games) licences.set(game.licence, (licences.get(game.licence) ?? 0) + 1);
const real = screens.filter((row) => row.status === 'ok' || row.status === 'recaptured').length;

const meta = {
  total: games.length,
  real,
  slice: slice.length,
  licences: [...licences.entries()].sort((a, b) => b[1] - a[1]),
};
fs.writeFileSync('data/meta.json', `${JSON.stringify(meta, null, 1)}\n`);

console.log(
  `catalogue: ${games.length} games, first slice ${slice.length}, ` +
    `${Math.round(fs.statSync('public/catalogue.json').size / 1024)} kB for the rest`,
);
