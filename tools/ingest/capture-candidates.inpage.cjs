// Capture candidate frames, with no eye in the loop.
// Usage, inside the browser:
//   const capture = require('/workspace/chats/<id>/tools/ingest/capture-candidates.inpage.cjs');
//   await capture({ context, games, concurrency: 4, budgetMs: 90000 });
//
// Each game gets 12 s for its first frame, one click in the middle of the canvas,
// then Enter, Space, ArrowLeft, ArrowRight, ArrowUp, a click at a quarter of the
// canvas and a click at three quarters, with a shot after each. The run stops at
// two frame changes.
//
// The tool decides for itself whether a frame is worth a look: a later frame must
// differ from the first by more than CHANGED, otherwise the game is marked
// `still` and nothing is written. A game whose page never draws a frame is
// marked `no-frame` and listed for a different treatment, not another retry.
//
// Candidates go to docs/review/candidates-capture/<slug>.webp. No card and no
// data row is touched here.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.resolve('docs/review/candidates-capture');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHANGED = 0.02;

function loadState(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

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
    return null;
  }
}

async function differs(a, b) {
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

module.exports = async function captureCandidates({ context, games, concurrency = 4, gapMs = 300, budgetMs = 90000, firstWaitMs = 12000, stateFile = 'capture-candidates.json' }) {
  fs.mkdirSync(OUT, { recursive: true });
  const STATE = path.resolve('tools/ingest/out', stateFile);
  const state = loadState(STATE);
  const save = () => fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
  const queue = games.filter((g) => !state[g.slug]);
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const game = queue[cursor];
      cursor += 1;
      if (gapMs) await sleep(gapMs);
      try {
        await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        let ready = false;
        const polls = Math.ceil(firstWaitMs / 500);
        for (let i = 0; i < polls; i += 1) {
          ready = await page
            .evaluate(() => {
              const own = [...document.querySelectorAll('canvas')].some((c) => c.width > 60 && c.height > 40);
              return own || document.querySelectorAll('iframe').length > 0;
            })
            .catch(() => false);
          if (ready) break;
          await page.waitForTimeout(500);
        }
        if (!ready) {
          report.push({ slug: game.slug, status: 'no-frame' });
          state[game.slug] = { status: 'no-frame', at: new Date().toISOString() };
          save();
          continue;
        }

        await page.bringToFront().catch(() => {});
        await page.waitForTimeout(800);
        let box = await page.locator('canvas').first().boundingBox().catch(() => null);
        if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
        await page.waitForTimeout(800);
        await page.bringToFront().catch(() => {});
        const first = await shoot(page);
        if (!first) {
          report.push({ slug: game.slug, status: 'no-frame' });
          state[game.slug] = { status: 'no-frame', at: new Date().toISOString() };
          save();
          continue;
        }

        const actions = ['Enter', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp'];
        let changes = 0;
        let best = null;
        let bestDiff = 0;
        let frame = first;
        for (const action of actions) {
          await page.bringToFront().catch(() => {});
          await page.keyboard.press(action).catch(() => {});
          await page.waitForTimeout(600);
          box = await page.locator('canvas').first().boundingBox().catch(() => null);
          if (action === 'ArrowUp' && box) {
            // The mouse may be what the game waits for: aim at the quarter marks.
            await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5).catch(() => {});
            await page.waitForTimeout(400);
            await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5).catch(() => {});
          }
          if (changes >= 2) break;
          await page.bringToFront().catch(() => {});
          const next = await shoot(page);
          if (!next) break;
          const diff = await differs(first, next);
          if (diff > CHANGED) changes += 1;
          if (diff > bestDiff) {
            bestDiff = diff;
            best = next;
          }
          frame = next;
        }

        if (!best) {
          report.push({ slug: game.slug, status: 'still', best: Number(bestDiff.toFixed(4)) });
          state[game.slug] = { status: 'still', at: new Date().toISOString() };
          save();
          continue;
        }
        await sharp(best).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(OUT, `${game.slug}.webp`));
        report.push({ slug: game.slug, status: 'candidate', changes, diff: Number(bestDiff.toFixed(4)) });
        state[game.slug] = { status: 'candidate', changes, diff: Number(bestDiff.toFixed(4)), at: new Date().toISOString() };
        save();
      } catch (error) {
        // A navigation that the browser aborts itself is not a game that never
        // draws. Keep those out of the no-frame list so they get another run.
        const text = String(error.message || error);
        report.push({ slug: game.slug, status: 'aborted', error: text.slice(0, 50) });
        state[game.slug] = { status: 'aborted', error: text.slice(0, 80), at: new Date().toISOString() };
        save();
      }
    }
    await page.close().catch(() => {});
  }

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker));
  const counts = report.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
  return { counts, seen: report.length };
};
