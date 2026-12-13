// Take a gameplay shot from a repo README instead of loading the game.
// Usage: node tools/ingest/readme-shots.mjs [--dry] [--limit=0]
//
// For each game whose card is still drawn, read the README from raw.github
// (main, master, then README.md / README.rst), list every image link, and keep
// the first that looks like a gameplay shot: the path or alt text says
// screenshot, gameplay, play, preview, shot, capture, demo, the game's own
// title, or the file sits in screenshots / screens / docs / images. The image
// must be 480 px wide or more and 1.2 to 2.4 times as wide as it is tall.
// Logos, badges, icons, banners, store art, licence art, avatars and social
// cards are refused.
//
// A GIF is welcome: a moving card is better than a drawn one. The card file is
// a webp of its first frame, because the card grid shows a still image.
//
// The new card goes straight to public/shots/<slug>.webp, and the drawn card
// moves to public/shots/.old first. data/screens.json marks the row
// `recaptured` with the reason `readme-shot`.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SHOTS = 'public/shots';
const OLD = path.join(SHOTS, '.old');
const STATE = 'tools/ingest/out/readme-shots.json';
const DRY = process.argv.includes('--dry');
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);

const GOOD = /(screenshot|screen-?shots?|gameplay|game-?play|in-?game|preview|^shot|shot[._-]|capture|demo|screens?\/|docs\/|images?\/)/i;
const BAD = /(logo|badge|icon|banner|store|licen[cs]e|avatar|social|shield|travis|workflow|sprite|favicon|cover|key-?art|header|hero|promo|poster)/i;

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const rowBySlug = new Map(screens.map((row) => [row.slug, row]));
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);

const drawn = games.filter((g) => rowBySlug.get(g.slug)?.status === 'placeholder' && !state[g.slug]);
const queue = LIMIT ? drawn.slice(0, LIMIT) : drawn;

async function get(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; GameHub card pass)' } });
    if (!res.ok) return null;
    return { body: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') ?? '' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function slugWords(game) {
  return game.slug.replace(/-/g, ' ');
}

async function readReadme(repo) {
  const base = repo.replace(/\/$/, '');
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(base);
  if (!m) return null;
  const [, owner, name] = m;
  const rawBase = `https://raw.githubusercontent.com/${owner}/${name}`;
  // Five requests at most, in the order that hits the README first: the API
  // would be one call but its unauthenticated limit is too small for 338 games.
  const tries = [
    ['HEAD', 'README.md'],
    ['HEAD', 'readme.md'],
    ['main', 'README.md'],
    ['master', 'README.md'],
    ['HEAD', 'README.rst'],
  ];
  for (const [branch, file] of tries) {
    const got = await get(`${rawBase}/${branch}/${file}`);
    if (got) return { text: got.body.toString('utf8'), dir: `${rawBase}/${branch}/`, owner, name };
  }
  return null;
}

function images(text, dir) {
  const found = [];
  const md = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  for (const m of text.matchAll(md)) found.push({ alt: m[1], url: m[2] });
  const html = /<img\s+[^>]*>/gi;
  for (const m of text.matchAll(html)) {
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(m[0])?.[1];
    const alt = /alt\s*=\s*["']([^"']*)["']/i.exec(m[0])?.[1] ?? '';
    if (src) found.push({ alt, url: src });
  }
  const rst = /\.\.\s+(?:image|figure)::\s*(\S+)/g;
  for (const m of text.matchAll(rst)) found.push({ alt: '', url: m[1] });
  return found
    .map((row) => {
      try {
        return { ...row, href: new URL(row.url, dir).href };
      } catch {
        return null;
      }
    })
    .filter((row) => row && /^https?:/.test(row.href));
}

function looksGood(candidate, game) {
  const tail = decodeURIComponent(candidate.href.split('/').slice(-2).join('/')).toLowerCase();
  const alt = (candidate.alt || '').toLowerCase();
  const hay = `${tail} ${alt}`;
  if (BAD.test(hay)) return false;
  if (GOOD.test(hay)) return true;
  return hay.includes(slugWords(game)) || (alt.length > 3 && game.title.toLowerCase().includes(alt));
}

async function evaluate(candidate) {
  const got = await get(candidate.href);
  if (!got || got.body.length < 4000) return null;
  const isGif = /gif/i.test(got.type) || /\.gif($|\?)/i.test(candidate.href);
  const buffer = got.body;
  const meta = await sharp(buffer, { pages: 1 }).metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) return null;
  const aspect = meta.width / meta.height;
  if (meta.width < 480 || aspect < 1.2 || aspect > 2.4) return null;
  const file = await sharp(buffer, { pages: 1 }).resize(880, 495, { fit: 'cover' }).webp({ quality: 84 }).toBuffer();
  return { buffer: file, isGif, width: meta.width, height: meta.height, url: candidate.href };
}

async function work(game) {
  const readme = await readReadme(game.repo);
  if (!readme) {
    state[game.slug] = { status: 'no-readme', at: new Date().toISOString() };
    save();
    return { status: 'no-readme' };
  }
  const links = images(readme.text, readme.dir).filter((c) => looksGood(c, game));
  for (const candidate of links.slice(0, 8)) {
    const shot = await evaluate(candidate);
    if (!shot) continue;
    if (!DRY) {
      fs.mkdirSync(OLD, { recursive: true });
      const live = path.join(SHOTS, `${game.slug}.webp`);
      const staged = path.join(SHOTS, `.staging`, `${game.slug}.webp`);
      fs.mkdirSync(path.dirname(staged), { recursive: true });
      fs.writeFileSync(staged, shot.buffer);
      if (fs.existsSync(live)) fs.renameSync(live, path.join(OLD, `${game.slug}.webp`));
      fs.renameSync(staged, live);
      const row = rowBySlug.get(game.slug);
      if (row) {
        row.status = 'recaptured';
        row.reason = 'readme-shot';
      }
    }
    state[game.slug] = { status: 'readme-shot', gif: shot.isGif, url: shot.url, at: new Date().toISOString() };
    save();
    return { status: 'readme-shot', gif: shot.isGif };
  }
  state[game.slug] = { status: links.length ? 'no-suitable-image' : 'no-image-link', at: new Date().toISOString() };
  save();
  return { status: state[game.slug].status };
}

let cursor = 0;
const results = [];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (cursor < queue.length) {
      const game = queue[cursor];
      cursor += 1;
      try {
        results.push({ slug: game.slug, ...(await work(game)) });
      } catch (error) {
        results.push({ slug: game.slug, status: 'error', error: String(error.message || error).slice(0, 60) });
      }
    }
  }),
);

if (!DRY) fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
const counts = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
const gifs = results.filter((r) => r.gif).length;
console.log(counts, 'gifs', gifs, 'seen', results.length, 'queue', queue.length);
