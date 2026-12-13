// Turn 2 capture: start the game, then wait for real motion.
//
//   const cap = require('<repo>/tools/ingest/capture-turn2.inpage.cjs');
//   await cap({ context, batch: 5, budgetMs: 105000, queue: 'capture-turn2-queue.json' });
//
// One page at a time, closed after each game. Click the canvas, click the
// biggest Play/Start/Begin/Continue/New Game control (again when it stays),
// press Space and Enter, then watch a 160x100 pixel sample for up to 12 s.
// A shot is good only after 30 different frames. A page that never moves is
// still shot but marked as a menu, so the drawn tile stays on the card.
// A page with no canvas gets one iframe or one game link.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'tools/ingest/out');
const STAGING = path.join(ROOT, 'public/shots/.staging2');
const STATE = path.join(OUT, 'capture-turn2-state.json');
const GAME_LIMIT_MS = 38000;
const MAX_BYTES = 120 * 1024;
const FRAMES_NEEDED = 30;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const START = /^(play|start|begin|continue|new game)\b|play now|start game|new game|click to (play|start)|tap to (play|start)/i;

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

async function cook(png, slug) {
  let quality = 82;
  let out = await sharp(png).resize(1280, 800, { fit: 'cover' }).webp({ quality }).toBuffer();
  while (out.length > MAX_BYTES && quality > 30) {
    quality -= 4;
    out = await sharp(png).resize(1280, 800, { fit: 'cover' }).webp({ quality }).toBuffer();
  }
  fs.writeFileSync(path.join(STAGING, `${slug}.webp`), out);
  return { bytes: out.length, quality };
}

async function isFlat(buf) {
  const stats = await sharp(buf).stats();
  const mean = stats.channels.reduce((s, c) => s + c.mean, 0) / stats.channels.length;
  const sd = stats.channels.reduce((s, c) => s + c.stdev, 0) / stats.channels.length;
  return mean < 12 || sd < 6;
}

/** The biggest visible control with a start word. Returns a locator or null. */
async function startControl(page) {
  let best = null;
  for (const frame of page.frames()) {
    try {
      const all = frame.locator('button, a, [role="button"], input[type="submit"], input[type="button"]');
      const count = Math.min(await all.count(), 80);
      for (let i = 0; i < count; i += 1) {
        const el = all.nth(i);
        const text = ((await el.innerText().catch(() => '')) || (await el.getAttribute('value').catch(() => '')) || '').trim();
        if (!text || text.length > 50 || !START.test(text)) continue;
        if (!(await el.isVisible().catch(() => false))) continue;
        const box = await el.boundingBox().catch(() => null);
        if (!box || box.width < 24 || box.height < 14) continue;
        const area = box.width * box.height;
        if (!best || area > best.area) best = { el, area, frame };
      }
    } catch {
      // cross-origin frame refused; skip it
    }
  }
  return best?.el ?? null;
}

async function clickControl(el) {
  try {
    await el.click({ timeout: 2500, force: true });
    return true;
  } catch {
    return false;
  }
}

async function canvasBox(page) {
  try {
    return await page.evaluate(() => {
      let best = null;
      for (const c of document.querySelectorAll('canvas')) {
        const r = c.getBoundingClientRect();
        if (r.width < 120 || r.height < 80) continue;
        const area = r.width * r.height;
        if (!best || area > best.area) best = { area, x: r.x, y: r.y, width: r.width, height: r.height };
      }
      if (best) return best;
      const f = [...document.querySelectorAll('iframe')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 200 && r.height > 150)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return f ? { x: f.x, y: f.y, width: f.width, height: f.height, frame: true } : null;
    });
  } catch {
    return null;
  }
}

/** One game link to the real game, when the page holds no canvas. */
async function gameLink(page) {
  try {
    return await page.evaluate(() => {
      const here = location.host;
      const anchors = [...document.querySelectorAll('a[href]')].filter((a) => {
        const r = a.getBoundingClientRect();
        return r.width > 10 && r.height > 8 && a.href.startsWith('http');
      });
      const worded = anchors.find((a) => /(^|\b)(play|start|play now|play game|launch|enter)(\b|$)/i.test((a.innerText || '').trim()));
      if (worded) return worded.href;
      const sameHost = anchors.find((a) => {
        const u = new URL(a.href);
        return u.host === here && /(play|game|index\.html)/i.test(u.pathname);
      });
      return sameHost?.href ?? null;
    });
  } catch {
    return null;
  }
}

/** Hash of a small screenshot. A new hash is a new frame. */
async function sample(page, clip) {
  try {
    const png = await page.screenshot({ type: 'png', clip, timeout: 3000 });
    return crypto.createHash('md5').update(png).digest('hex');
  } catch {
    return null;
  }
}

/**
 * Count different canvas frames inside the page for a while. One round trip,
 * so a 100 ms sample is real: a 12 s watch sees over 100 frames.
 */
async function watchFrames(page, ms, need) {
  try {
    return await page.evaluate(
      async ({ ms, need }) => {
        const pick = () => [...document.querySelectorAll('canvas')].filter((c) => c.width > 60 && c.height > 40).slice(0, 2);
        const scratch = document.createElement('canvas');
        scratch.width = 32;
        scratch.height = 20;
        const ctx = scratch.getContext('2d', { willReadFrequently: true });
        const seen = new Set();
        let unreadable = 0;
        const started = performance.now();
        while (performance.now() - started < ms) {
          const canvases = pick();
          if (!canvases.length) return -1;
          let out = '';
          for (const canvas of canvases) {
            try {
              ctx.clearRect(0, 0, 32, 20);
              ctx.drawImage(canvas, 0, 0, 32, 20);
              const data = ctx.getImageData(0, 0, 32, 20).data;
              for (let i = 0; i < data.length; i += 7) out += String.fromCharCode(data[i]);
            } catch {
              unreadable += 1;
              break;
            }
          }
          if (out.replace(/\0/g, '').length === 0) unreadable += 1;
          else seen.add(out);
          if (seen.size >= need) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        // -1 means the canvas cannot be copied (WebGL or a tainted frame).
        return unreadable > 10 && seen.size < 2 ? -1 : seen.size;
      },
      { ms, need },
    );
  } catch {
    return -1;
  }
}

async function shootOne(context, game) {
  const started = Date.now();
  const page = await context.newPage();
  // A tab in the background stops painting. Bring it forward or the canvas
  // read stays on one frame.
  await page.bringToFront().catch(() => {});
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.setViewportSize({ width: 1280, height: 800 });
  const out = { slug: game.slug, status: 'menu', reason: 'loads forever' };
  try {
    await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
    await sleep(800);
    let box = await canvasBox(page);
    let followed = '';
    if (!box) {
      // One iframe first.
      for (let i = 0; i < 8 && !box; i += 1) {
        await sleep(500);
        box = await canvasBox(page);
      }
    }
    if (!box) {
      // Then one link to the real game.
      const link = await gameLink(page);
      if (link) {
        followed = link;
        await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
        for (let i = 0; i < 10 && !box; i += 1) {
          await sleep(500);
          box = await canvasBox(page);
        }
      }
    }
    out.followed = followed || undefined;
    if (!box) {
      out.reason = 'no canvas after one iframe or link';
      return out;
    }

    // Click the canvas centre.
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
    await sleep(700);
    // Biggest start control, and again when it stays.
    for (let i = 0; i < 2; i += 1) {
      const control = await startControl(page);
      if (!control) break;
      await clickControl(control);
      out.buttons = (out.buttons ?? 0) + 1;
      await sleep(900);
    }
    // Space and Enter once.
    await page.keyboard.press('Space').catch(() => {});
    await sleep(600);
    await page.keyboard.press('Enter').catch(() => {});
    await sleep(600);
    const late = await startControl(page);
    if (late) {
      await clickControl(late);
      out.buttons = (out.buttons ?? 0) + 1;
      await sleep(700);
    }

    // Watch a small pixel sample for up to 12 s; 30 hashes are 30 frames.
    const fresh = await canvasBox(page);
    const b = fresh ?? box;
    const width = 160;
    const height = 100;
    const clip = {
      x: Math.max(0, Math.min(1280 - width, Math.round(b.x + b.width / 2 - width / 2))),
      y: Math.max(0, Math.min(800 - height, Math.round(b.y + b.height / 2 - height / 2))),
      width,
      height,
    };
    await page.bringToFront().catch(() => {});
    // Canvas pixels first, in one in-page loop; screenshots cover WebGL/iframe.
    let frames = await watchFrames(page, 6000, FRAMES_NEEDED);
    if (frames < 2) {
      // Still looks like a menu: click twice more, then watch again.
      await page.mouse.click(640, 400).catch(() => {});
      await sleep(400);
      await page.mouse.click(640, 400).catch(() => {});
      await sleep(400);
      frames = Math.max(frames, await watchFrames(page, 5000, FRAMES_NEEDED));
    }
    if (frames < 0) {
      // The canvas cannot be read. Fall back to a slow screenshot sample.
      const shots = new Set();
      frames = 0;
      for (let i = 0; i < 24; i += 1) {
        const hash = await sample(page, clip);
        if (hash) shots.add(hash);
        frames = shots.size;
        if (frames >= FRAMES_NEEDED) break;
        await sleep(150);
      }
    }
    out.frames = frames;
    await page.bringToFront().catch(() => {});
    await sleep(400);
    const png = await page.screenshot({ type: 'png', timeout: 6000 });
    if (await isFlat(png)) {
      out.reason = 'blank canvas';
      return out;
    }
    if (frames >= FRAMES_NEEDED) {
      const cooked = await cook(png, game.slug);
      out.status = 'staged';
      out.reason = 'play field, 30+ frames';
      out.bytes = cooked.bytes;
      out.quality = cooked.quality;
      return out;
    }
    // Shot anyway, but not a good picture: keep the drawn tile.
    out.reason = `menu, only ${frames} different frames`;
    const cooked = await cook(png, `menu-${game.slug}`);
    out.bytes = cooked.bytes;
    return out;
  } catch (error) {
    out.reason = 'loads forever';
    out.error = String(error.message || error).slice(0, 80);
    return out;
  } finally {
    await Promise.race([page.close().catch(() => {}), sleep(2000)]);
    out.ms = Date.now() - started;
  }
}

module.exports = async function captureTurn2({ context, batch = 5, budgetMs = 105000, queue = 'capture-turn2-queue.json' }) {
  fs.mkdirSync(STAGING, { recursive: true });
  const games = loadJson(path.join(OUT, queue), []);
  const state = loadJson(STATE, {});
  const todo = games.filter((g) => !state[g.slug]);
  const report = [];
  const started = Date.now();
  for (const game of todo.slice(0, batch)) {
    if (Date.now() - started > budgetMs) break;
    const result = await Promise.race([
      shootOne(context, game),
      sleep(GAME_LIMIT_MS).then(() => ({ slug: game.slug, status: 'menu', reason: 'timed out after 38 s', ms: GAME_LIMIT_MS })),
    ]);
    state[game.slug] = { ...result, at: new Date().toISOString() };
    saveState(state);
    report.push(result);
  }
  const counts = report.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
  return {
    done: Object.keys(state).length,
    left: games.length - Object.keys(state).length,
    thisRun: report.length,
    counts,
    openPages: context.pages().length,
    report,
  };
};
