// Worklist for the words pass.
// Usage: node tools/ingest/text-audit.mjs
//
// Finds three things in data/games.json:
//   1. a blurb (pitch) under 90 characters,
//   2. a formula-style description: it repeats the title, credits the jam, or
//      says "a <genre> game" without saying what you do,
//   3. tags that are all stock: browser, jam, open source, the language or the
//      jam year, with nothing about the game itself.
// Writes tools/ingest/out/text-audit.json and prints the counts.
import fs from 'node:fs';

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));

const STOCK = new Set([
  'jam', 'browser', 'open source', 'js13k', 'html5', 'canvas', 'javascript', 'js', 'typescript',
  'web', 'small', 'short', 'minimal', 'indie', 'game', 'games', '2020', '2021', '2022', '2023',
  '2024', '2025', '2026', 'ldjam', 'ludum dare', 'game jam',
]);

const formula = (game) => {
  const text = game.description.trim();
  const lower = text.toLowerCase();
  if (lower.includes(game.title.toLowerCase()) && text.length < 160) return true;
  if (/js13kgames? 20\d\d game by @/i.test(text)) return true;
  if (/^a (browser|free|small|short|2d|3d) (game|puzzle|platformer) (from|by)\b/i.test(text)) return true;
  if (/^\S.*— a (js13k|ludum|game ?jam)/i.test(text)) return true;
  return false;
};

const rows = [];
const counts = { shortPitch: 0, formula: 0, stockTags: 0, any: 0 };
for (const game of games) {
  const shortPitch = (game.pitch ?? '').trim().length < 90;
  const isFormula = formula(game);
  const stockTags = (game.tags ?? []).length > 0 && game.tags.every((tag) => STOCK.has(tag.toLowerCase()));
  if (shortPitch) counts.shortPitch += 1;
  if (isFormula) counts.formula += 1;
  if (stockTags) counts.stockTags += 1;
  if (!shortPitch && !isFormula && !stockTags) continue;
  counts.any += 1;
  rows.push({
    slug: game.slug,
    title: game.title,
    repo: game.repo,
    pitch: game.pitch,
    description: game.description,
    tags: game.tags,
    why: [shortPitch && 'short pitch', isFormula && 'formula description', stockTags && 'stock-only tags'].filter(Boolean),
  });
}

fs.writeFileSync('tools/ingest/out/text-audit.json', `${JSON.stringify(rows, null, 1)}\n`);
console.log('games', games.length, counts);
