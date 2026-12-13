// Give a card image to every game that has none.
// Usage:
//   node tools/ingest/cards-fill.mjs --og --limit=40      only the og:image pass
//   node tools/ingest/cards-fill.mjs --placeholder        only the drawn cards
//   node tools/ingest/cards-fill.mjs                      both, in that order
//
// Order of preference: a frame from the capture pass (already on disk), then the
// page's own og:image / twitter:image, then a drawn placeholder card.
//
// The og:image is trusted only when it looks like a game frame: at least 400 px
// wide, an aspect between 1.2 and 2.4, and a path that says nothing about a
// logo, an icon, an avatar, a banner or a share card. The download is written to
// public/shots/.staging first and renamed into place, so a failed download never
// leaves a broken card.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const GAMES = 'data/games.json';
const SHOTS = 'public/shots';
const STAGING = path.join(SHOTS, '.staging');
const STATE = 'tools/ingest/out/cards.json';
const W = 880;
const H = 495;
const SMALL_W = 440;
const SMALL_H = 248;

const args = new Set(process.argv.slice(2));
const DO_OG = args.has('--og') || args.size === 0;
const DO_PLACEHOLDER = args.has('--placeholder') || args.size === 0;
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);

fs.mkdirSync(STAGING, { recursive: true });
const games = JSON.parse(fs.readFileSync(GAMES, 'utf8'));
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);

const missing = games.filter((g) => !fs.existsSync(path.join(SHOTS, `${g.slug}.webp`)));

const BAD = /(logo|icon|avatar|banner|share|social|twitter|card|placeholder|default|sprite|favicon|header|hero|cover)/i;

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameHub card pass)' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pickImage(html, base) {
  const meta = [...html.matchAll(/<meta\s+[^>]*>/gi)].map((m) => m[0]);
  const wanted = [];
  for (const tag of meta) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!key || !content) continue;
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'twitter:image' || key === 'twitter:image:src') {
      wanted.push(content);
    }
  }
  for (const raw of wanted) {
    try {
      const url = new URL(raw, base);
      if (BAD.test(url.pathname)) continue;
      return url.href;
    } catch {
      continue;
    }
  }
  return null;
}

async function tryOg(game) {
  const html = await fetchText(game.playUrl);
  if (!html) return null;
  const src = pickImage(html, game.playUrl);
  if (!src) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let buffer;
  try {
    const res = await fetch(src, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameHub card pass)' } });
    if (!res.ok) return null;
    buffer = Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  if (buffer.length < 8000) return null;
  const meta = await sharp(buffer).metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) return null;
  const aspect = meta.width / meta.height;
  if (meta.width < 400 || aspect < 1.2 || aspect > 2.4) return null;
  const out = path.join(STAGING, `${game.slug}.webp`);
  await sharp(buffer).resize(W, H, { fit: 'cover' }).webp({ quality: 82 }).toFile(out);
  return { source: 'og', url: src, width: meta.width, height: meta.height };
}

function palette(slug) {
  const hash = crypto.createHash('sha1').update(slug).digest();
  const hue = hash[0] * 360 / 256;
  return { hue, seed: hash };
}

function initials(title, slug) {
  const words = title.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const one = words[0] ?? slug;
  return one.slice(0, 2).toUpperCase();
}

async function drawPlaceholder(game) {
  const { hue } = palette(game.slug);
  const bg = `hsl(${hue.toFixed(0)}, 24%, 12%)`;
  const glow = `hsl(${hue.toFixed(0)}, 32%, 18%)`;
  const ink = `hsl(${hue.toFixed(0)}, 14%, 92%)`;
  const mark = initials(game.title, game.slug);
  // The container ships no fonts, so fonts.conf points at the Inter file in
  // tools/ingest/fonts. Set FONTCONFIG_FILE before running this script.
  const title = game.title.length > 34 ? `${game.title.slice(0, 33)}…` : game.title;
  const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <pattern id="grain" width="6" height="6" patternUnits="userSpaceOnUse">
        <path d="M0 6 L6 0" stroke="${ink}" stroke-opacity="0.045" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="${W}" height="${H}" fill="${bg}"/>
    <rect width="${W}" height="${H}" fill="${glow}" opacity="0.5"/>
    <rect width="${W}" height="${H}" fill="url(#grain)"/>
    <rect x="0" y="0" width="10" height="${H}" fill="#7bdc4f"/>
    <text x="72" y="330" font-family="Inter" font-size="230" font-weight="700" fill="${ink}" fill-opacity="0.92">${safe(mark)}</text>
    <text x="78" y="404" font-family="Inter" font-size="40" font-weight="600" fill="${ink}" fill-opacity="0.72">${safe(title)}</text>
    <text x="78" y="446" font-family="Inter" font-size="24" letter-spacing="4" fill="${ink}" fill-opacity="0.42">${safe(game.genre.toUpperCase())}</text>
  </svg>`;
  const out = path.join(STAGING, `${game.slug}.webp`);
  await sharp(Buffer.from(svg)).webp({ quality: 86 }).toFile(out);
  return out;
}

function install(slug) {
  fs.renameSync(path.join(STAGING, `${slug}.webp`), path.join(SHOTS, `${slug}.webp`));
}

async function run(list, worker, limit) {
  const queue = limit ? list.slice(0, limit) : list;
  let cursor = 0;
  const results = [];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (cursor < queue.length) {
        const game = queue[cursor];
        cursor += 1;
        const result = await worker(game);
        results.push({ slug: game.slug, ...result });
        save();
      }
    }),
  );
  return results;
}

let og = 0;
let placeholders = 0;

if (DO_OG) {
  const todo = missing.filter((g) => !state[g.slug]);
  const results = await run(todo, async (game) => {
    const found = await tryOg(game);
    if (!found) {
      state[game.slug] = { status: 'none', at: new Date().toISOString() };
      return { status: 'none' };
    }
    install(game.slug);
    state[game.slug] = { status: 'og', url: found.url, at: new Date().toISOString() };
    og += 1;
    return { status: 'og', url: found.url };
  }, LIMIT);
  console.log('og pass:', results.filter((r) => r.status === 'og').length, 'of', results.length);
}

if (DO_PLACEHOLDER) {
  const todo = games.filter((g) => !fs.existsSync(path.join(SHOTS, `${g.slug}.webp`)));
  const results = await run(todo, async (game) => {
    await drawPlaceholder(game);
    install(game.slug);
    state[game.slug] = { status: 'placeholder', at: new Date().toISOString() };
    placeholders += 1;
    return { status: 'placeholder' };
  }, LIMIT);
  console.log('placeholder pass:', results.length);
}

const counts = {};
for (const entry of Object.values(state)) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
console.log('state', counts);
console.log('cards on disk', games.filter((g) => fs.existsSync(path.join(SHOTS, `${g.slug}.webp`))).length, 'of', games.length);
