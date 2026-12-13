// Turn 5 capture: a play field may stand still. A card shows the game.
//
//   const cap = require('<repo>/tools/ingest/capture-turn3.inpage.cjs');
//   await cap({ context, batch: 8, budgetMs: 100000 });
//
// One page at a time, closed after each game. Wait for a canvas, read a pixel
// sample inside the page. If the frame stands still, click the canvas once,
// wait 2 s and read again. Shoot at 1280x800 whatever the result, unless the
// page is a solid colour. The pictures are then checked by eye: a title, a
// menu or a name entry is dropped and the drawn tile stays.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'tools/ingest/out');
const STAGING = path.join(ROOT, 'public/shots/.staging5');
const STATE = path.join(OUT, 'capture-turn5-state.json');
const GAME_LIMIT_MS = 30000;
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

/** Solid colour or an empty page. A dark game with one sprite is not solid. */
async function isSolid(buf) {
  const stats = await sharp(buf).stats();
  const mean = stats.channels.reduce((s, c) => s + c.mean, 0) / stats.channels.length;
  const sd = stats.channels.reduce((s, c) => s + c.stdev, 0) / stats.channels.length;
  return sd < 2.5 || (mean < 8 && sd < 5);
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

/** Read a 32x20 canvas sample for a while, inside the page. */
async function watchFrames(page, ms) {
  try {
    return await page.evaluate(
      async ({ ms }) => {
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
          await new Promise((r) => setTimeout(r, 50));
        }
        return unreadable > 10 && seen.size < 2 ? -1 : seen.size;
      },
      { ms },
    );
  } catch {
    return -1;
  }
}

async function shootOne(context, game) {
  const started = Date.now();
  const page = await context.newPage();
  await page.bringToFront().catch(() => {});
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  await page.setViewportSize({ width: 1280, height: 800 });
  const out = { slug: game.slug, status: 'menu', reason: 'loads forever' };
  try {
    await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => {});
    await sleep(600);
    let box = await canvasBox(page);
    for (let i = 0; i < 10 && !box; i += 1) {
      await sleep(500);
      box = await canvasBox(page);
    }
    if (!box) {
      out.reason = 'no canvas';
      return out;
    }
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
    await sleep(600);
    await page.bringToFront().catch(() => {});
    let frames = await watchFrames(page, 2000);
    // A still frame may be a menu. Try the keys a menu may listen for. Stop at
    // the first attempt that makes the canvas move.
    if (frames >= 0 && frames < 2) {
      out.paused = true;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const attempts = [
        ['Space', async () => page.keyboard.press('Space'), 1000],
        ['Enter', async () => page.keyboard.press('Enter'), 1000],
        ['click', async () => page.mouse.click(cx, cy), 1500],
        [
          'ArrowDown+Enter',
          async () => {
            await page.keyboard.press('ArrowDown');
            await sleep(300);
            await page.keyboard.press('Enter');
          },
          1000,
        ],
      ];
      out.attempts = [];
      for (const [name, act, waitMs] of attempts) {
        await act().catch(() => {});
        await sleep(waitMs);
        const read = await watchFrames(page, 1200);
        frames = Math.max(frames, read);
        out.attempts.push([name, read]);
        if (frames >= 2) {
          out.startedBy = name;
          break;
        }
      }
    }
    out.frames = frames;
    if (frames === 0 || frames === 1) {
      out.reason = 'menu, no key started it';
      return out;
    }
    await page.bringToFront().catch(() => {});
    await sleep(400);
    const png = await page.screenshot({ type: 'png', timeout: 6000 });
    if (await isSolid(png)) {
      out.reason = 'solid colour';
      return out;
    }
    const cooked = await cook(png, game.slug);
    out.status = 'staged';
    out.reason = 'frame captured';
    out.bytes = cooked.bytes;
    out.quality = cooked.quality;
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

module.exports = async function captureTurn5({ context, batch = 8, budgetMs = 100000, queue = 'capture-turn5-queue.json' }) {
  fs.mkdirSync(STAGING, { recursive: true });
  // A page that outlived its 30 s cap can wedge the next connection. Sweep it.
  for (const open of context.pages()) {
    if (/example\.com|about:blank/.test(open.url())) continue;
    await Promise.race([open.close().catch(() => {}), sleep(2000)]);
  }
  const games = loadJson(path.join(OUT, queue), []);
  const state = loadJson(STATE, {});
  const todo = games.filter((g) => !state[g.slug]);
  const report = [];
  const started = Date.now();
  for (const game of todo.slice(0, batch)) {
    if (Date.now() - started > budgetMs) break;
    const result = await Promise.race([
      shootOne(context, game),
      sleep(GAME_LIMIT_MS).then(() => ({ slug: game.slug, status: 'menu', reason: 'timed out after 30 s', ms: GAME_LIMIT_MS })),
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
