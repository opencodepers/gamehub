// Take a gameplay shot from a repo README, at scale.
// Usage: node tools/ingest/readme-shots.mjs [--limit=200] [--dry]
//
// For each game whose card is still drawn, read the README from raw.github
// (HEAD, main, master; README.md then README.rst), list every image link and
// judge the image itself.
//
// Clear shots are taken with no eye-check: the image path says screenshot,
// screen, gameplay, play, preview, capture or gif, or it sits in a screenshots
// or docs folder, it is 640 px wide or more, and the path says nothing about a
// logo, badge, icon, banner, store or social card. Those become the card and are
// marked `readme-auto`.
//
// Everything else that is close is written to docs/review/candidates and listed
// in tools/ingest/out/readme-candidates.json. `make-sheets.mjs` turns those into
// contact sheets for a person to judge; none of them touches the site.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SHOTS = 'public/shots';
const OLD = path.join(SHOTS, '.old');
const STATE = 'tools/ingest/out/readme-auto.json';
const CANDIDATES = 'tools/ingest/out/readme-candidates.json';
const CANDIDATE_DIR = 'docs/review/candidates';
const DRY = process.argv.includes('--dry');
const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=0').split('=')[1]);

const CLEAR = /(screenshot|screen-?shot|screen|gameplay|game-?play|preview|capture|\.gif)/i;
const FOLDER = /\/(screenshots?|docs|images?)\//i;
const BAD = /(logo|badge|icon|banner|store|licen[cs]e|avatar|social|shield|travis|workflow|sprite|favicon|cover|key-?art|header|hero|promo|poster)/i;

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const rowBySlug = new Map(screens.map((row) => [row.slug, row]));
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const candidates = fs.existsSync(CANDIDATES) ? JSON.parse(fs.readFileSync(CANDIDATES, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
const saveCandidates = () => fs.writeFileSync(CANDIDATES, `${JSON.stringify(candidates, null, 1)}\n`);

const WANT = (process.argv.find((a) => a.startsWith('--status=')) ?? '--status=placeholder').split('=')[1];
const SLUG_FILE = (process.argv.find((a) => a.startsWith('--slugs=')) ?? '').split('=')[1];
const only = SLUG_FILE && fs.existsSync(SLUG_FILE)
  ? new Set(JSON.parse(fs.readFileSync(SLUG_FILE, 'utf8')).map((row) => row.slug))
  : null;
const drawn = games.filter(
  (g) =>
    rowBySlug.get(g.slug)?.status === WANT &&
    !state[g.slug] &&
    /^https:\/\/github\.com\//.test(g.repo) &&
    (!only || only.has(g.slug)),
);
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

async function readReadme(repo) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(repo.replace(/\/$/, ''));
  if (!m) return null;
  const [, owner, name] = m;
  const rawBase = `https://raw.githubusercontent.com/${owner}/${name}`;
  // Five requests at most, in the order that hits the README first.
  const tries = [
    ['HEAD', 'README.md'],
    ['HEAD', 'readme.md'],
    ['main', 'README.md'],
    ['master', 'README.md'],
    ['HEAD', 'README.rst'],
  ];
  for (const [branch, file] of tries) {
    const got = await get(`${rawBase}/${branch}/${file}`);
    if (got) return { text: got.body.toString('utf8'), dir: `${rawBase}/${branch}/` };
  }
  return null;
}

function images(text, dir) {
  const found = [];
  for (const m of text.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) found.push({ alt: m[1], url: m[2] });
  for (const m of text.matchAll(/<img\s+[^>]*>/gi)) {
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(m[0])?.[1];
    const alt = /alt\s*=\s*["']([^"']*)["']/i.exec(m[0])?.[1] ?? '';
    if (src) found.push({ alt, url: src });
  }
  for (const m of text.matchAll(/\.\.\s+(?:image|figure)::\s*(\S+)/g)) found.push({ alt: '', url: m[1] });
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

const pathOf = (href) => {
  try {
    return decodeURIComponent(new URL(href).pathname);
  } catch {
    return '';
  }
};

/** True when the path alone says this is a real game shot, not art. */
export function clearShot(href, width) {
  const p = pathOf(href);
  if (BAD.test(p)) return false;
  if (width < 640) return false;
  return CLEAR.test(p) || FOLDER.test(p);
}

async function evaluate(href) {
  const got = await get(href);
  if (!got || got.body.length < 4000) return null;
  const meta = await sharp(got.body, { pages: 1 }).metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) return null;
  const aspect = meta.width / meta.height;
  if (meta.width < 480 || aspect < 1.2 || aspect > 2.4) return null;
  const card = await sharp(got.body, { pages: 1 }).resize(1280, null).webp({ quality: 82 }).toBuffer();
  return { card, width: meta.width, height: meta.height, gif: /gif/i.test(got.type) || /\.gif($|\?)/i.test(href), aspect };
}

async function work(game) {
  const readme = await readReadme(game.repo);
  if (!readme) {
    state[game.slug] = { status: 'no-readme', at: new Date().toISOString() };
    save();
    return { status: 'no-readme' };
  }
  const links = images(readme.text, readme.dir).filter((c) => !BAD.test(pathOf(c.href))).slice(0, 10);
  const soft = [];
  for (const link of links) {
    const shot = await evaluate(link.href);
    if (!shot) continue;
    if (clearShot(link.href, shot.width)) {
      if (!DRY) {
        fs.mkdirSync(OLD, { recursive: true });
        const live = path.join(SHOTS, `${game.slug}.webp`);
        const staged = path.join(SHOTS, `.staging`, `${game.slug}.webp`);
        fs.mkdirSync(path.dirname(staged), { recursive: true });
        fs.writeFileSync(staged, shot.card);
        if (fs.existsSync(live)) fs.renameSync(live, path.join(OLD, `${game.slug}.webp`));
        fs.renameSync(staged, live);
        const row = rowBySlug.get(game.slug);
        if (row) {
          row.status = 'recaptured';
          row.reason = 'readme-auto';
        }
      }
      state[game.slug] = { status: 'readme-auto', gif: shot.gif, url: link.href, at: new Date().toISOString() };
      save();
      return { status: 'readme-auto', gif: shot.gif };
    }
    soft.push({ url: link.href, card: shot.card, width: shot.width, height: shot.height });
  }
  if (soft.length) {
    if (!DRY) {
      fs.mkdirSync(CANDIDATE_DIR, { recursive: true });
      const tile = await sharp(soft[0].card).resize(320, 180, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(path.join(CANDIDATE_DIR, `${game.slug}.png`), tile);
    }
    candidates[game.slug] = { url: soft[0].url, width: soft[0].width, height: soft[0].height, title: game.title };
    saveCandidates();
    state[game.slug] = { status: 'sheet', at: new Date().toISOString() };
    save();
    return { status: 'sheet' };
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
console.log(counts, 'gifs', results.filter((r) => r.gif).length, 'seen', results.length);
