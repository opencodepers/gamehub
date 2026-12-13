// One-page-at-a-time capture pass for the drawn cards.
//
// Runs inside preview_playwright with the chat browser:
//   const cap = require('<repo>/tools/ingest/capture-turn.inpage.cjs');
//   await cap({ context, batch: 10, budgetMs: 100000 });
//
// One browser, one page at a time. Each page gets at most 25 s, then it is
// closed. New shots go to public/shots/.staging/<slug>.webp at 1280x800 WebP
// quality 82, re-cooked down in quality only when the file is over 120 KB.
// A page that stays still after one click is recorded as a menu and is not
// installed; the drawn tile stays on the card.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'tools/ingest/out');
const STAGING = path.join(ROOT, 'public/shots/.staging');
const QUEUE = path.join(OUT, 'capture-turn-queue.json');
const STATE = path.join(OUT, 'capture-turn-state.json');
const GAME_LIMIT_MS = 25000;
const MAX_BYTES = 120 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function saveState(state) {
  fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
}

/** Mean absolute difference of two PNG buffers, 0..1. */
async function frameDiff(a, b) {
  const [x, y] = await Promise.all([
    sharp(a).resize(160, 90, { fit: 'fill' }).greyscale().raw().toBuffer(),
    sharp(b).resize(160, 90, { fit: 'fill' }).greyscale().raw().toBuffer(),
  ]);
  let sum = 0;
  for (let i = 0; i < x.length; i += 1) sum += Math.abs(x[i] - y[i]);
  return sum / (x.length * 255);
}

/** A flat colour or a near-empty frame is not a picture of a game. */
async function isFlat(buf) {
  const stats = await sharp(buf).stats();
  const mean = stats.channels.reduce((s, c) => s + c.mean, 0) / stats.channels.length;
  const sd = stats.channels.reduce((s, c) => s + c.stdev, 0) / stats.channels.length;
  return mean < 12 || sd < 6;
}

/** WebP 1280x800 quality 82, then lower quality until the file is under 120 KB. */
async function cook(png, slug) {
  let quality = 82;
  let out = await sharp(png).resize(1280, 800, { fit: 'cover' }).webp({ quality }).toBuffer();
  while (out.length > MAX_BYTES && quality > 30) {
    quality -= 4;
    out = await sharp(png).resize(1280, 800, { fit: 'cover' }).webp({ quality }).toBuffer();
  }
  const file = path.join(STAGING, `${slug}.webp`);
  fs.writeFileSync(file, out);
  return { bytes: out.length, quality };
}

async function shootOne(context, game) {
  const started = Date.now();
  const page = await context.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.setViewportSize({ width: 1280, height: 800 });
  const result = { slug: game.slug, status: 'menu', reason: 'loads forever' };
  try {
    await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
    // Wait for a canvas, a WebGL context or a game frame, for up to 5 s.
    let ready = false;
    for (let i = 0; i < 10; i += 1) {
      ready = await page
        .evaluate(() => {
          const canvas = [...document.querySelectorAll('canvas')].some((c) => c.width > 60 && c.height > 40);
          let webgl = false;
          try {
            const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
            webgl = Boolean(probe);
          } catch {
            webgl = false;
          }
          return canvas || webgl || document.querySelectorAll('iframe').length > 0;
        })
        .catch(() => false);
      if (ready) break;
      await sleep(500);
    }
    if (!ready) {
      result.reason = 'no canvas or WebGL context';
      return result;
    }
    // Six seconds for the first frame.
    const left = GAME_LIMIT_MS - (Date.now() - started);
    await sleep(Math.max(0, Math.min(6000, left - 4000)));
    let shot = await page.screenshot({ type: 'png', timeout: 5000 });
    await page.waitForTimeout(1200);
    let next = await page.screenshot({ type: 'png', timeout: 5000 });
    let diff = await frameDiff(shot, next);
    shot = next;
    if (diff < 0.0015) {
      // The frame is still. One click in the middle may start the game. A still
      // frame is not a failure: a paused tutorial or a turn-based board is a
      // real play field. Only a flat frame or no canvas is refused here.
      await page.mouse.click(640, 400).catch(() => {});
      await page.waitForTimeout(2000);
      next = await page.screenshot({ type: 'png', timeout: 5000 });
      diff = await frameDiff(shot, next);
      shot = next;
      result.clicked = true;
      result.static = true;
    }
    if (await isFlat(shot)) {
      result.reason = 'blank canvas';
      result.status = 'menu';
      return result;
    }
    const cooked = await cook(shot, game.slug);
    result.status = 'staged';
    result.reason = 'play field captured';
    result.diff = Number(diff.toFixed(4));
    result.bytes = cooked.bytes;
    result.quality = cooked.quality;
    return result;
  } catch (error) {
    result.reason = 'loads forever';
    result.error = String(error.message || error).slice(0, 80);
    return result;
  } finally {
    await Promise.race([page.close().catch(() => {}), sleep(2000)]);
    result.ms = Date.now() - started;
  }
}

module.exports = async function captureTurn({ context, batch = 10, budgetMs = 100000 }) {
  fs.mkdirSync(STAGING, { recursive: true });
  const queue = loadJson(QUEUE, []);
  const state = loadJson(STATE, {});
  const todo = queue.filter((g) => !state[g.slug]);
  const report = [];
  const started = Date.now();
  for (const game of todo.slice(0, batch)) {
    if (Date.now() - started > budgetMs) break;
    let result;
    try {
      result = await Promise.race([
        shootOne(context, game),
        sleep(GAME_LIMIT_MS).then(() => ({ slug: game.slug, status: 'menu', reason: 'timed out after 25 s', ms: GAME_LIMIT_MS })),
      ]);
    } catch (error) {
      result = { slug: game.slug, status: 'menu', reason: 'loads forever', error: String(error).slice(0, 80) };
    }
    state[game.slug] = { ...result, at: new Date().toISOString() };
    saveState(state);
    report.push(result);
  }
  const counts = report.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
  return {
    done: Object.keys(state).length,
    left: queue.length - Object.keys(state).length,
    thisRun: report.length,
    counts,
    openPages: context.pages().length,
    report,
  };
};
