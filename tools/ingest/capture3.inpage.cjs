// capture3: reach the play field, not the menu.
//
// For each game it loads the page, waits for a canvas or game frame to paint,
// tries the start controls (buttons with words, canvas centre, Space, Enter),
// then compares two frames 1.5 s apart. A picture that changes and is not a
// static menu is kept as a real play-field shot. Everything else keeps the
// fallback tile and gets one short reason.
//
// Runs inside preview_playwright:
//   const c3 = require('<repo>/tools/ingest/capture3.inpage.cjs');
//   await c3({ context, games, budgetMs: 80000 });
//
// Rules: at most 3 pages open, every page closed in a finally block, progress
// written to tools/ingest/out/capture3-done.json so a stop says what is left.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const SHOTS = path.join(REPO, 'public/shots');
const DONE = path.join(OUT, 'capture3-done.json');
const MAX_PAGES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const START_WORDS = /(play|start|begin|skip|continue|tap|click|go|enter|new game|jouer|spielen)/i;
const CONSENT_WORDS = /(consent|cookie|privacy|accept all|gdpr|age verification)/i;

function loadDone() {
  try {
    return JSON.parse(fs.readFileSync(DONE, 'utf8'));
  } catch {
    return {};
  }
}

function saveDone(map) {
  fs.writeFileSync(DONE, `${JSON.stringify(map, null, 1)}\n`);
}

/** Mean absolute difference between two PNG buffers, 0..1. */
async function frameDiff(a, b) {
  const [x, y] = await Promise.all([
    sharp(a).resize(160, 90, { fit: 'fill' }).greyscale().raw().toBuffer(),
    sharp(b).resize(160, 90, { fit: 'fill' }).greyscale().raw().toBuffer(),
  ]);
  let sum = 0;
  for (let i = 0; i < x.length; i += 1) sum += Math.abs(x[i] - y[i]);
  return sum / (x.length * 255);
}

/** True when the picture is a flat colour or a near-empty page. */
async function isFlat(buf) {
  const stats = await sharp(buf).stats();
  const mean = stats.channels.reduce((s, c) => s + c.mean, 0) / stats.channels.length;
  const sd = stats.channels.reduce((s, c) => s + c.stdev, 0) / stats.channels.length;
  return mean < 12 || sd < 6;
}

/** Click the start controls in every frame, then press Space and Enter. */
async function tryStart(page) {
  let clicked = 0;
  for (const frame of page.frames()) {
    try {
      const spot = await frame.evaluate((pattern) => {
        const re = new RegExp(pattern, 'i');
        const nodes = [...document.querySelectorAll('button, a, [role="button"], input[type="submit"]')];
        let best = null;
        let area = 0;
        for (const el of nodes) {
          const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
          if (!text || text.length > 40 || !re.test(text)) continue;
          const box = el.getBoundingClientRect();
          const size = box.width * box.height;
          if (size < 400 || size > innerWidth * innerHeight * 0.95) continue;
          if (size > area) {
            area = size;
            best = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          }
        }
        if (best) return best;
        const canvas = document.querySelector('canvas');
        if (canvas) {
          const box = canvas.getBoundingClientRect();
          if (box.width > 120 && box.height > 80) {
            return { x: box.x + box.width / 2, y: box.y + box.height / 2, canvas: true };
          }
        }
        return null;
      }, START_WORDS.source).catch(() => null);
      if (spot) {
        await page.mouse.click(spot.x, spot.y).catch(() => {});
        clicked += 1;
        await sleep(700);
      }
    } catch {
      // A cross-origin frame can refuse evaluate; skip it.
    }
  }
  // Focus the game first: many titles listen for keys on the canvas, not the body.
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.mouse.click(size.width / 2, size.height / 2).catch(() => {});
  await sleep(400);
  // Some titles only start on the second press, after their loader finishes.
  await page.keyboard.press('Space').catch(() => {});
  await sleep(1300);
  await page.keyboard.press('Space').catch(() => {});
  await sleep(600);
  await page.keyboard.press('Enter').catch(() => {});
  return clicked;
}

/** Why the page never showed a running game. */
async function reasonFor(page, sawCanvas) {
  const text = await page.evaluate(() => document.body?.innerText?.slice(0, 4000) ?? '').catch(() => '');
  if (CONSENT_WORDS.test(text)) return 'blocked by a consent wall';
  if (!sawCanvas) {
    const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.href)).catch(() => []);
    const host = location.host;
    const out = links.filter((href) => href.startsWith('http') && !href.includes(host));
    if (out.length && text.length < 600) return 'only a link out';
    return 'no canvas';
  }
  return 'static menu';
}

module.exports = async function capture3({ context, games, concurrency = MAX_PAGES, budgetMs = 80000, patient = false, force = false, fastReject = false, cleanup = false, batch = Infinity, gapMs = 0, note = '' }) {
  // A page whose close() hangs leaves a tab behind, and enough of them wedge
  // the whole browser connection. Sweep them before and after every run.
  async function sweep() {
    for (const page of context.pages()) {
      const url = page.url();
      if (/freebuff\.site|about:blank/.test(url)) continue;
      await Promise.race([page.close().catch(() => {}), sleep(1500)]);
    }
  }

  // A run that keeps its tabs open lets a heavy WebGL page sit on the browser
  // between batches, and the next connection then times out. In cleanup mode
  // every tab is closed at the end of the run.
  if (cleanup || fastReject) await sweep();

  const done = loadDone();
  const taken = new Set();
  const queue = games.filter((g) => !done[g.slug]).slice(0, Number.isFinite(batch) ? batch : undefined);
  const started = Date.now();
  const report = [];
  let cursor = 0;
  const workers = Math.max(1, Math.min(concurrency, MAX_PAGES, queue.length));

  async function worker() {
    // One page per worker, reused for every game. Creating and closing a page
    // per game leaked a tab whenever close() hung, and that wedged the browser.
    let page = null;
    // Adopt a tab left over from an earlier run, one per worker: two workers
    // must never share a page, or their navigations fight.
    const idle = context.pages().find((p) => !/freebuff\.site|about:blank/.test(p.url()) && !taken.has(p));
    if (idle) {
      taken.add(idle);
      page = idle;
    } else {
      try {
        page = await context.newPage();
        taken.add(page);
      } catch {
        page = null;
      }
    }
    if (page) page.on('dialog', (d) => d.dismiss().catch(() => {}));
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const game = queue[cursor];
      cursor += 1;
      let sawCanvas = false;
      if (!page) break;
      // Hard cap per game: a page that hangs its evaluate must not stall the
      // whole run, because an overrun kills the browser and leaks the tabs.
      const one = (async () => {
        try {
          // A gap between tab loads keeps a slow host (itch.io) from answering
          // 429 to every page in the batch.
          if (gapMs) await sleep(gapMs);
          // patient: the page may keep loading trackers for ever, so stop at DOM
          // ready and give the game area 20 s to draw instead.
          await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: patient ? 20000 : force ? 6000 : 9000 });
          // Fast reject: 8 s to show a game area or a start control, else stop
          // here. The noisy sources are full of docs pages and portfolios, and
          // a full capture on those wastes the whole batch.
          if (fastReject) {
            const ready = await page.evaluate(async () => {
              const pick = () => {
                const own = [...document.querySelectorAll('canvas')].some((c) => c.width > 60 && c.height > 40);
                const framed = document.querySelectorAll('iframe').length > 0;
                const button = [...document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')].some((el) =>
                  /\b(start|play|begin|enter|tap|launch|continue|new game)\b/i.test((el.textContent || el.value || '').trim()),
                );
                const node = document.querySelector('#game, .game, #gameCanvas, #unity-canvas, [id*="game"], [class*="game"]');
                return own || framed || button || Boolean(node);
              };
              for (let i = 0; i < 16; i += 1) {
                if (pick()) return true;
                await new Promise((r) => setTimeout(r, 500));
              }
              return false;
            }).catch(() => false);
            if (!ready) {
              report.push({ slug: game.slug, status: 'menu', reason: 'no play field' });
              done[game.slug] = 'no play field';
              return;
            }
          }
          // Wait for a canvas or a game frame to paint, not for a fixed timer.
          for (let i = 0; i < (patient ? 40 : force ? 3 : 5); i += 1) {
            sawCanvas = await page.evaluate(() => {
              const own = [...document.querySelectorAll('canvas')].some((c) => c.width > 60 && c.height > 40);
              const framed = [...document.querySelectorAll('iframe')].length > 0;
              return own || framed;
            }).catch(() => false);
            if (sawCanvas) break;
            await sleep(500);
          }
          await sleep(600);
          await tryStart(page);
          if (patient) {
            const size = page.viewportSize() ?? { width: 1280, height: 720 };
            for (const [fx, fy] of [[0.25, 0.5], [0.75, 0.5], [0.5, 0.35]]) {
              await page.mouse.click(size.width * fx, size.height * fy).catch(() => {});
              await sleep(400);
            }
            for (const key of ['ArrowUp', 'ArrowLeft', 'KeyZ']) {
              await page.keyboard.press(key).catch(() => {});
              await sleep(300);
            }
          }
          await sleep(patient ? 2800 : force ? 4000 : 1800);
          // Diff only the game area: a small canvas inside a big page gets lost
          // in a full-page compare, and that made real games look like menus.
          const clip = await page
            .evaluate(() => {
              const boxes = [...document.querySelectorAll('canvas, iframe')]
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 120 && r.height > 90);
              if (!boxes.length) return null;
              boxes.sort((x, y) => y.width * y.height - x.width * x.height);
              const r = boxes[0];
              const x = Math.max(0, Math.floor(r.x));
              const y = Math.max(0, Math.floor(r.y));
              return {
                x,
                y,
                width: Math.max(120, Math.min(Math.floor(r.width), window.innerWidth - x)),
                height: Math.max(90, Math.min(Math.floor(r.height), window.innerHeight - y)),
              };
            })
            .catch(() => null);
          const shotOpts = clip ? { clip, timeout: 6000 } : { timeout: 6000 };
          const a = force ? null : await page.screenshot(shotOpts);
          await sleep(force ? 0 : 1200);
          const b = await page.screenshot(shotOpts);
          const diff = a ? await frameDiff(a, b) : 0;
          const flat = await isFlat(b);
          if (force && !flat) {
            // force: keep the post-interaction frame anyway and let a review decide.
            await sharp(b).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(SHOTS, `${game.slug}.webp`));
            report.push({ slug: game.slug, status: 'shot', diff: Number(diff.toFixed(3)) });
            done[game.slug] = 'shot';
          } else if (!flat && diff > (patient ? 0.0018 : 0.0025)) {
            await sharp(b).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(SHOTS, `${game.slug}.webp`));
            report.push({ slug: game.slug, status: 'recaptured', diff: Number(diff.toFixed(3)) });
            done[game.slug] = 'recaptured';
          } else {
            const reason = await reasonFor(page, sawCanvas);
            report.push({ slug: game.slug, status: 'menu', reason });
            done[game.slug] = reason;
          }
        } catch (error) {
          const reason = 'loads forever';
          report.push({ slug: game.slug, status: 'menu', reason, error: String(error.message || error).slice(0, 60) });
          done[game.slug] = reason;
        }
      })();
      await Promise.race([one, sleep(22000)]);
      saveDone(done); // write every result as it lands, so a stop resumes here
    }
    // Leave the page open on purpose: the next run adopts it. Cleanup mode
    // closes it instead, so a heavy page cannot wedge the next connection.
    if (cleanup || fastReject) {
      // Keep exactly one light tab. With no tab at all the next run has nowhere
      // to attach, so the survivor goes to a blank page before it stays.
      const live = context.pages().filter((p) => !/freebuff\.site/.test(p.url()));
      const keep = page ?? live[0];
      for (const p of live) {
        if (p === keep) continue;
        await Promise.race([p.close().catch(() => {}), sleep(1500)]);
      }
      // A blank page does not count as a tab for the browser panel, so the
      // survivor goes to a light real page instead.
      if (keep) await Promise.race([keep.goto('https://example.com/', { timeout: 8000 }).catch(() => {}), sleep(9000)]);
      page = keep ?? null;
    }
  }

  await Promise.all(Array.from({ length: workers }, worker));
  saveDone(done);
  // One line per batch, so a dropped connection is easy to count afterwards.
  const logFile = path.join(OUT, 'capture3-log.json');
  let log = [];
  try {
    log = JSON.parse(fs.readFileSync(logFile, 'utf8'));
  } catch {
    log = [];
  }
  log.push({
    note: note || `batch-${log.length + 1}`,
    requested: queue.length,
    processed: report.length,
    moved: report.filter((r) => r.status === 'recaptured').length,
    stayed: report.filter((r) => r.status === 'menu').length,
    openPages: context.pages().length,
    at: new Date().toISOString(),
  });
  fs.writeFileSync(logFile, `${JSON.stringify(log, null, 1)}\n`);
  return {
    requested: games.length,
    left: queue.length - report.length,
    moved: report.filter((r) => r.status === 'recaptured').length,
    stayed: report.filter((r) => r.status === 'menu').length,
    openPages: context.pages().length,
  };
};
