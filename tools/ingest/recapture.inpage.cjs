// Re-capture screenshots after clicking the start control, for pages whose
// first frame is a menu. Runs inside preview_playwright, where `context` and
// Node are available:
//
//   const rc = require('<repo>/tools/ingest/recapture.inpage.cjs');
//   await rc({ context, slugs, concurrency: 4 });
//
// Progress lands in tools/ingest/out/recapture-done.json, so the next call
// continues where the last one stopped. Shots are written as PNG and
// `node tools/ingest/capture.mjs --convert` turns them into WebP.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const SHOTS = path.join(REPO, 'public/shots');
const DONE = path.join(OUT, 'recapture-done.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadDone() {
  try {
    return new Set(JSON.parse(fs.readFileSync(DONE, 'utf8')));
  } catch {
    return new Set();
  }
}

function saveDone(set) {
  fs.writeFileSync(DONE, `${JSON.stringify([...set].sort(), null, 1)}\n`);
}

/** Click the biggest control that carries a word, up to three times. */
async function pressStart(tab) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const spot = await tab.evaluate(() => {
      const wordy = (el) => {
        const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
        return text.length > 0 && text.length < 40 && /[a-z]{3,}/i.test(text);
      };
      const nodes = [...document.querySelectorAll('button, a, [role="button"], input[type="submit"], input[type="button"]')];
      let best = null;
      let area = 0;
      for (const el of nodes) {
        const box = el.getBoundingClientRect();
        const size = box.width * box.height;
        if (size < 600 || size > innerWidth * innerHeight * 0.9) continue;
        if (box.bottom < 0 || box.top > innerHeight) continue;
        if (!wordy(el) && el.tagName !== 'BUTTON') continue;
        if (size > area) {
          area = size;
          best = { x: box.x + box.width / 2, y: box.y + box.height / 2, tag: el.tagName };
        }
      }
      if (!best) {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          const box = canvas.getBoundingClientRect();
          if (box.width > 100 && box.height > 100) {
            return { x: box.x + box.width / 2, y: box.y + box.height / 2, tag: 'CANVAS' };
          }
        }
      }
      return best;
    });
    if (!spot) return false;
    await tab.mouse.click(spot.x, spot.y).catch(() => {});
    await tab.keyboard.press('Enter').catch(() => {});
    await sleep(600);
  }
  return true;
}

async function shoot(tab, slug) {
  const file = path.join(SHOTS, `${slug}.png`);
  try {
    await tab.screenshot({ path: file, timeout: 6000 });
    return true;
  } catch {
    return false;
  }
}

module.exports = async function recapture({ context, slugs, pairs, concurrency = 4, budgetMs = 85000 }) {
  const games = JSON.parse(fs.readFileSync(path.join(REPO, 'data/games.json'), 'utf8'));
  const byslug = new Map(games.map((g) => [g.slug, g]));
  // `pairs` covers candidates that are not in the catalogue yet.
  for (const p of pairs ?? []) byslug.set(p.slug, { slug: p.slug, playUrl: p.url });
  const done = loadDone();
  const queue = slugs.filter((s) => !done.has(s) && byslug.has(s));
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    let tab = null;
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const slug = queue[cursor];
      cursor += 1;
      const game = byslug.get(slug);
      try {
        // Reuse one tab per worker: opening a new page per game leaves tabs
        // behind when a frozen page ignores close(), and that floods the browser.
        if (!tab) {
          tab = await context.newPage();
          // Jam games pop alert() on load; an unhandled dialog kills the run.
          tab.on('dialog', (d) => d.dismiss().catch(() => {}));
        }
        await tab.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 9000 });
        await sleep(1500);
        await pressStart(tab);
        await sleep(4000);
        const ok = await shoot(tab, slug);
        report.push({ slug, ok });
      } catch (error) {
        // A frozen page wedges the reused tab, so start a clean one next time.
        report.push({ slug, ok: false, error: String(error.message || error).slice(0, 80) });
        if (tab) tab.close().catch(() => {});
        tab = null;
      }
      done.add(slug);
      if (context.pages().length > 6) {
        if (tab) tab.close().catch(() => {});
        tab = null;
      }
      if (report.length % 10 === 0) saveDone(done);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, worker);
  await Promise.all(workers);
  saveDone(done);
  await sleep(300);

  return {
    requested: slugs.length,
    left: queue.length - report.length,
    ok: report.filter((r) => r.ok).length,
    failed: report.filter((r) => !r.ok).length,
    done: done.size,
  };
};
