// Append authored entries to the catalogue.
// Usage: node tools/ingest/append.mjs [--dry]
// Reads every tools/ingest/out/entries/*.json file, checks each entry, then
// appends the good ones to data/games.json. No duplicates by slug, by title or
// by play URL.

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const ENTRIES = path.join(OUT, 'entries');
const DAY = process.env.ADDED_DATE ?? new Date().toISOString().slice(0, 10);
const GENRES = new Set(['Action', 'Platformer', 'Puzzle', 'Strategy', 'RPG', 'Simulation', 'Idle', 'Board & Cards']);
const DRY = process.argv.includes('--dry');

const norm = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function main() {
  if (!fs.existsSync(ENTRIES)) {
    console.log('no entries directory');
    return;
  }

  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const bySlug = new Set(games.map((g) => g.slug));
  const byTitle = new Set(games.map((g) => norm(g.title)));
  const byUrl = new Set(games.map((g) => g.playUrl.replace(/\/+$/, '')));
  const rejects = [];
  const added = [];

  for (const file of fs.readdirSync(ENTRIES).filter((f) => f.endsWith('.json'))) {
    const entries = JSON.parse(fs.readFileSync(path.join(ENTRIES, file), 'utf8'));
    for (const entry of entries) {
      const url = String(entry.playUrl ?? '').replace(/\/+$/, '');
      if (!entry.slug || bySlug.has(entry.slug)) {
        rejects.push({ slug: entry.slug, reason: 'duplicate slug' });
        continue;
      }
      if (byTitle.has(norm(entry.title ?? ''))) {
        rejects.push({ slug: entry.slug, reason: 'duplicate title' });
        continue;
      }
      if (byUrl.has(url)) {
        rejects.push({ slug: entry.slug, reason: 'duplicate play url' });
        continue;
      }
      if (!GENRES.has(entry.genre)) {
        rejects.push({ slug: entry.slug, reason: `genre ${entry.genre}` });
        continue;
      }
      if (!/^https:\/\//.test(url)) {
        rejects.push({ slug: entry.slug, reason: 'play url is not https' });
        continue;
      }
      // A game whose best picture is still a menu keeps the designed fallback
      // tile, so it needs no file on disk. Everything else needs a shot.
      if (entry.menu !== true && !fs.existsSync(path.join('public/shots', `${entry.slug}.webp`))) {
        rejects.push({ slug: entry.slug, reason: 'no screenshot' });
        continue;
      }
      bySlug.add(entry.slug);
      byTitle.add(norm(entry.title));
      byUrl.add(url);
      added.push({
        slug: entry.slug,
        title: entry.title,
        pitch: entry.pitch,
        description: entry.description,
        genre: entry.genre,
        tags: entry.tags,
        repo: entry.repo,
        licence: entry.licence,
        playUrl: url,
        embed: entry.embed !== false,
        thumbnail: `shots/${entry.slug}.webp`,
        year: entry.year,
        players: entry.players ?? 'single',
        added: DAY,
      });
    }
  }

  if (!DRY) {
    const merged = [...games, ...added].sort((a, b) => a.slug.localeCompare(b.slug));
    fs.writeFileSync('data/games.json', `${JSON.stringify(merged, null, 2)}\n`);
  }

  fs.writeFileSync(path.join(OUT, 'append-rejects.json'), `${JSON.stringify(rejects, null, 1)}\n`);
  console.log(`added: ${added.length}, rejected: ${rejects.length}, total: ${games.length + added.length}`);
}

main();
