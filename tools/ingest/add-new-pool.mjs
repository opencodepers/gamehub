// Turn the verified new pool plus written pitches into catalogue entries.
//
// Usage:
//   node tools/ingest/add-new-pool.mjs --images      # fetch social images to out/new-images
//   node tools/ingest/add-new-pool.mjs               # append entries and screens rows
//
// The written text comes from tools/ingest/out/entries-new/*.json, one object per
// game with slug, title, pitch, description, genre, tags, players and year. A game
// with a wide page image gets a real card; the rest get the designed fallback tile
// with the reason "no usable frame". Nothing enters without a pitch and tags.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT = 'tools/ingest/out';
const SHOTS = 'public/shots';
const IMAGES = path.join(OUT, 'new-images');
const GENRES = new Set(['Action', 'Platformer', 'Puzzle', 'Strategy', 'RPG', 'Simulation', 'Idle', 'Board & Cards']);
const MODE_IMAGES = process.argv.includes('--images');
const DAY = process.env.ADDED_DATE ?? new Date().toISOString().slice(0, 10);

const pool = JSON.parse(fs.readFileSync(path.join(OUT, 'pool-new.json'), 'utf8'));
const bySlug = new Map(pool.map((row) => [row.slug, row]));

function written() {
  const dir = path.join(OUT, 'entries-new');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

async function downloadImages() {
  fs.mkdirSync(IMAGES, { recursive: true });
  let got = 0;
  for (const row of pool) {
    const dest = path.join(IMAGES, `${row.slug}.jpg`);
    if (fs.existsSync(dest) || !row.ogImage) continue;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(row.ogImage, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0' } });
      clearTimeout(timer);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(buf, { pages: 1 }).metadata().catch(() => null);
      if (!meta || !meta.width || !meta.height) continue;
      // Only wide pictures read as a play field on a card.
      if (meta.width < 480 || meta.width / meta.height < 1.2) continue;
      fs.writeFileSync(dest, buf);
      got += 1;
    } catch {
      // A picture we cannot get is not a reason to drop a game.
    }
  }
  console.log('images kept', got, 'of', pool.length);
}

async function append() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
  const seenSlug = new Set(games.map((g) => g.slug));
  const seenTitle = new Set(games.map((g) => g.title.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const seenUrl = new Set(games.map((g) => g.playUrl.replace(/\/+$/, '')));
  const rejects = [];
  const added = [];

  for (const entry of written()) {
    const row = bySlug.get(entry.slug);
    if (!row) {
      rejects.push({ slug: entry.slug, reason: 'not in the verified pool' });
      continue;
    }
    if (seenSlug.has(entry.slug)) {
      rejects.push({ slug: entry.slug, reason: 'duplicate slug' });
      continue;
    }
    const normTitle = entry.title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seenTitle.has(normTitle)) {
      rejects.push({ slug: entry.slug, reason: 'duplicate title' });
      continue;
    }
    if (seenUrl.has(row.homepage.replace(/\/+$/, ''))) {
      rejects.push({ slug: entry.slug, reason: 'duplicate play url' });
      continue;
    }
    if (!GENRES.has(entry.genre)) {
      rejects.push({ slug: entry.slug, reason: `genre ${entry.genre}` });
      continue;
    }
    if (typeof entry.pitch !== 'string' || entry.pitch.length < 40) {
      rejects.push({ slug: entry.slug, reason: 'no pitch' });
      continue;
    }
    if (!Array.isArray(entry.tags) || entry.tags.length < 3 || entry.tags.length > 6) {
      rejects.push({ slug: entry.slug, reason: 'tags' });
      continue;
    }

    const shot = path.join(IMAGES, `${entry.slug}.jpg`);
    let status = 'menu';
    if (fs.existsSync(shot)) {
      await sharp(shot).resize(880, 495, { fit: 'cover' }).webp({ quality: 84 }).toFile(path.join(SHOTS, `${entry.slug}.webp`));
      status = 'ok';
    }

    added.push({
      slug: entry.slug,
      title: entry.title,
      pitch: entry.pitch,
      description: entry.description ?? `${entry.title} is free and open source, with a browser build from its own repository.`,
      genre: entry.genre,
      tags: entry.tags.map((t) => String(t).toLowerCase()),
      repo: row.repo,
      licence: row.licence,
      playUrl: row.homepage,
      embed: entry.embed !== false,
      thumbnail: `shots/${entry.slug}.webp`,
      year: Number(entry.year) || 2024,
      players: entry.players === 'multi' ? 'multi' : 'single',
      added: DAY,
    });
    seenSlug.add(entry.slug);
    seenTitle.add(normTitle);
    seenUrl.add(row.homepage.replace(/\/+$/, ''));
    screens.push({
      slug: entry.slug,
      status,
      reason: status === 'ok' ? 'page social image' : 'no usable frame',
    });
  }

  const merged = [...games, ...added].sort((a, b) => a.slug.localeCompare(b.slug));
  fs.writeFileSync('data/games.json', `${JSON.stringify(merged, null, 2)}\n`);
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
  fs.writeFileSync(path.join(OUT, 'add-new-rejects.json'), `${JSON.stringify(rejects, null, 1)}\n`);
  console.log('added', added.length, 'rejected', rejects.length, 'total', merged.length);
  console.log('with a real card', added.length - added.filter((a) => screens.find((s) => s.slug === a.slug && s.status === 'menu')).length);
}

if (MODE_IMAGES) await downloadImages();
else await append();
