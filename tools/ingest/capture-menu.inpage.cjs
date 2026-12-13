// Menu re-capture for games whose card shows a menu.
// Usage, inside the browser:
//   const recapture = require('/workspace/chats/<id>/tools/ingest/capture-menu.inpage.cjs');
//   await recapture({ context, games: [{ slug, playUrl }], concurrency: 2, gapMs: 3000 });
//
// Patient mode: 20 s for the first frame, one click in the middle of the canvas,
// then up to three keys three seconds apart with a shot after each. Pressing
// stops at two frame changes.
//
// The new frame goes to public/shots/.staging/<slug>.webp. The card image is
// not touched here: swap.mjs replaces it only when the review says the frame is
// a play field, so a failed capture never leaves a broken card.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const STAGING = path.resolve('public/shots/.staging');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadState(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

// Crop the biggest visible canvas out of a page shot. An element screenshot
// hangs when the canvas is hidden or sits in a frame that never paints, so the
// page shot with a clip is the safe way to get the frame.
async function shoot(page) {
  const box = await page
    .evaluate(() => {
      let best = null;
      for (const c of document.querySelectorAll('canvas')) {
        const r = c.getBoundingClientRect();
        const area = r.width * r.height;
        if (!best || area > best.area) best = { area, x: r.x, y: r.y, w: r.width, h: r.height };
      }
      return best;
    })
    .catch(() => null);
  const viewport = page.viewportSize() ?? { width: 1024, height: 700 };
  try {
    if (box && box.w > 80 && box.h > 60) {
      const x = Math.max(0, Math.round(box.x));
      const y = Math.max(0, Math.round(box.y));
      const width = Math.min(Math.round(box.w), viewport.width - x, 2400);
      const height = Math.min(Math.round(box.h), viewport.height - y, 2400);
      if (width > 80 && height > 60) return await page.screenshot({ type: 'png', clip: { x, y, width, height }, timeout: 5000 });
    }
    return await page.screenshot({ type: 'png', timeout: 5000 });
  } catch {
    return page.screenshot({ type: 'png', timeout: 5000 }).catch(() => null);
  }
}

async function changed(a, b) {
  try {
    const [x, y] = await Promise.all([sharp(a).raw().toBuffer(), sharp(b).raw().toBuffer()]);
    if (x.length !== y.length) return 1;
    let diff = 0;
    let seen = 0;
    for (let i = 0; i < x.length; i += 499) {
      seen += 1;
      if (x[i] !== y[i]) diff += 1;
    }
    return diff / seen;
  } catch {
    return 0;
  }
}

module.exports = async function captureMenu({
  context,
  games,
  concurrency = 2,
  gapMs = 3000,
  budgetMs = 240000,
  firstWaitMs = 20000,
  stateFile = 'menu-recapture.json',
}) {
  fs.mkdirSync(STAGING, { recursive: true });
  const STATE = path.resolve('tools/ingest/out', stateFile);
  const state = loadState(STATE);
  const queue = games.filter((g) => !state[g.slug]);
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    const page = await context.newPage();
    // A page that is stuck should cost seconds, not half a minute: more games
    // get a turn that way.
    page.setDefaultTimeout(10000);
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const game = queue[cursor];
      cursor += 1;
      if (gapMs) await sleep(gapMs);
      try {
        await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
        // 20 s by default for the first frame: poll for a canvas or a game frame.
        let ready = false;
        const polls = Math.ceil(firstWaitMs / 500);
        for (let i = 0; i < polls; i += 1) {
          ready = await page.evaluate(() => {
            const own = [...document.querySelectorAll('canvas')].some((c) => c.width > 60 && c.height > 40);
            return own || document.querySelectorAll('iframe').length > 0;
          }).catch(() => false);
          if (ready) break;
          await page.waitForTimeout(500);
        }
        if (!ready) {
          report.push({ slug: game.slug, status: 'menuOnly', reason: 'no frame' });
          state[game.slug] = { status: 'menuOnly', reason: 'no frame', at: new Date().toISOString() };
          fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
          continue;
        }

        // A tab in the background stops painting, so a canvas screenshot hangs.
        // Bring the tab forward before every shot.
        await page.bringToFront().catch(() => {});
        await page.waitForTimeout(1500);
        const box = await page.locator('canvas').first().boundingBox().catch(() => null);
        if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
        await page.waitForTimeout(1500);

        let frame = await shoot(page);
        let changes = 0;
        let keys = 0;
        for (let i = 0; i < 3; i += 1) {
          await page.bringToFront().catch(() => {});
          await page.keyboard.press(i === 0 ? 'Enter' : i === 1 ? 'Space' : 'ArrowUp').catch(() => {});
          keys += 1;
          await page.waitForTimeout(3000);
          await page.bringToFront().catch(() => {});
          const next = await shoot(page);
          if (!next) break;
          if ((await changed(frame, next)) > 0.002) changes += 1;
          frame = next;
          if (changes >= 2) break;
        }

        if (!frame) {
          report.push({ slug: game.slug, status: 'menuOnly', reason: 'no frame' });
          state[game.slug] = { status: 'menuOnly', reason: 'no frame', at: new Date().toISOString() };
          fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
          continue;
        }
        await sharp(frame).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(STAGING, `${game.slug}.webp`));
        const status = changes >= 2 ? 'staged' : changes === 1 ? 'staged-one' : 'menuOnly';
        report.push({ slug: game.slug, status, changes, keys });
        state[game.slug] = { status, changes, keys, at: new Date().toISOString() };
        fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
      } catch (error) {
        report.push({ slug: game.slug, status: 'menuOnly', reason: 'loads forever', error: String(error.message || error).slice(0, 60) });
        state[game.slug] = { status: 'menuOnly', reason: 'loads forever', at: new Date().toISOString() };
        fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
      }
    }
    await page.close().catch(() => {});
  }

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker));
  const counts = report.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
  return { queued: queue.length, requested: games.length, counts, report };
};
