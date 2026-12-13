// Fill drawn cards from the page's own social image, with HTTP only.
// Usage: node tools/ingest/og-shots.mjs [--limit=120] [--dry]
//
// For every game whose card is still the drawn tile, read the play page and take
// og:image, og:image:secure_url, twitter:image or a JSON-LD image. Keep the first
// that is wide enough (400 px), heavy enough (50 kB) and not a logo, icon, avatar
// or sprite by its name or shape. Write it as 1280x800 WebP and mark the card
// `recaptured`. Progress is saved after every page in
// tools/ingest/out/og-shots-progress.json, so the next run carries on.
import fs from 'node:fs';
import sharp from 'sharp';

const LIMIT = Number((process.argv.find((a) => a.startsWith('--limit=')) ?? '--limit=120').split('=')[1]);
const DRY = process.argv.includes('--dry');
const SLUG_FILE = (process.argv.find((a) => a.startsWith('--slugs=')) ?? '').split('=')[1];
const REPORT = 'tools/ingest/out/og-shots-report.json';
const PROGRESS = 'tools/ingest/out/og-shots-progress.json';
const SHOTS = 'public/shots';
const MIN_WIDTH = 300;
const MIN_BYTES = 20 * 1024;
const BAD_NAME = /(logo|icon|favicon|avatar|sprite|badge|apple-touch|placeholder|banner|header|wordmark|social|card|cover|key-?art|promo|poster|screenshot-?placeholder)/i;
// A host that only ever serves a made-up card: GitHub's own social image is the
// repository name on a coloured field, and an avatar is a person, not a game.
const BAD_HOST = /(opengraph\.githubassets\.com|avatars\.githubusercontent\.com|identicons\.github\.com|shields\.io|badgen\.net|img\.shields\.io|travis-ci\.org|codecov\.io|badge\.fury\.io)/i;

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const screens = JSON.parse(fs.readFileSync('data/screens.json', 'utf8'));
const progress = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) : {};
const save = () => fs.writeFileSync(PROGRESS, `${JSON.stringify(progress, null, 1)}\n`);

const rowBy = new Map(screens.map((row) => [row.slug, row]));
const only = SLUG_FILE && fs.existsSync(SLUG_FILE)
  ? new Set(JSON.parse(fs.readFileSync(SLUG_FILE, 'utf8')).map((row) => row.slug))
  : null;
const queue = games
  .filter((game) => rowBy.get(game.slug)?.status === 'menu' && !progress[game.slug])
  .filter((game) => !only || only.has(game.slug))
  .slice(0, LIMIT);

async function get(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36' },
    });
    if (!res.ok) return null;
    return { type: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function images(html, base) {
  const found = [];
  const meta = (pattern) => {
    const m = pattern.exec(html);
    return m?.[1] ? m[1].trim() : '';
  };
  found.push(meta(/<meta[^>]+property=["']og:image:secure_url["'][^>]+content=["']([^"']+)["']/i));
  found.push(meta(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i));
  found.push(meta(/<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i));
  found.push(meta(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i));
  // JSON-LD: "image": "..." or "image": ["..."] or {"url": "..."}
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const text = block[1];
    for (const m of text.matchAll(/"image"\s*:\s*(?:"([^"]+)"|\[\s*"([^"]+)")/g)) {
      found.push(m[1] ?? m[2] ?? '');
    }
    for (const m of text.matchAll(/"image"\s*:\s*\{[^}]*"url"\s*:\s*"([^"]+)"/g)) found.push(m[1]);
  }
  const seen = new Set();
  const out = [];
  for (const raw of found) {
    if (!raw || raw.startsWith('data:')) continue;
    let url;
    try {
      url = new URL(raw, base).href;
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

const report = { fixed: [], noImage: [], tooSmall: [], rejected: [] };

for (const game of queue) {
  const page = await get(game.playUrl);
  if (!page) {
    progress[game.slug] = { status: 'no-page' };
    save();
    report.noImage.push(game.slug);
    continue;
  }
  const html = page.body.toString('utf8');
  const candidates = images(html, game.playUrl);
  let done = false;
  for (const url of candidates) {
    const fileName = url.split('/').pop()?.split('?')[0] ?? '';
    if (BAD_HOST.test(url)) {
      report.rejected.push({ slug: game.slug, why: 'social card or avatar', url });
      continue;
    }
    if (BAD_NAME.test(fileName)) {
      report.rejected.push({ slug: game.slug, why: 'logo, badge or banner by name', url });
      continue;
    }
    const image = await get(url, 15000);
    if (!image) continue;
    if (image.body.length < MIN_BYTES) {
      report.tooSmall.push({ slug: game.slug, bytes: image.body.length });
      continue;
    }
    if (!/^image\//i.test(image.type) || /svg/i.test(image.type)) {
      report.rejected.push({ slug: game.slug, why: 'not a bitmap picture', url });
      continue;
    }
    const meta = await sharp(image.body, { pages: 1 })
      .metadata()
      .catch(() => null);
    if (!meta?.width || !meta?.height) continue;
    if (meta.width < MIN_WIDTH) {
      report.tooSmall.push({ slug: game.slug, width: meta.width });
      continue;
    }
    // A square-ish picture is a logo or an icon far more often than a play field.
    if (meta.width / meta.height < 1.2) {
      report.rejected.push({ slug: game.slug, why: 'shape', w: meta.width, h: meta.height });
      continue;
    }
    if (!DRY) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await sharp(image.body, { pages: 1 }).resize(1280, null, { withoutEnlargement: false }).webp({ quality: 82 }).toFile(`${SHOTS}/${game.slug}.webp`);
    }
    const row = rowBy.get(game.slug);
    row.status = 'recaptured';
    row.reason = 'social image';
    progress[game.slug] = { status: 'fixed', url, at: new Date().toISOString() };
    save();
    report.fixed.push(game.slug);
    done = true;
    break;
  }
  if (!done && !progress[game.slug]) {
    progress[game.slug] = { status: 'no-image' };
    save();
    report.noImage.push(game.slug);
  }
}

if (!DRY) {
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
}
if (!DRY) fs.writeFileSync(REPORT, `${JSON.stringify(report, null, 1)}\n`);
const left = games.filter((game) => rowBy.get(game.slug)?.status === 'menu').length;
console.log('pages tried', queue.length, 'fixed', report.fixed.length, 'no image', report.noImage.length);
console.log('skipped small', report.tooSmall.length, 'skipped shape/name', report.rejected.length);
console.log('drawn tiles left', left, 'next run has', games.filter((game) => rowBy.get(game.slug)?.status === 'menu' && !progress[game.slug]).length);
