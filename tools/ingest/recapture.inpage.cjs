// Re-capture screenshots after clicking the start control. Runs inside
// preview_playwright, where `context` and Node are available:
//
//   const rc = require('<repo>/tools/ingest/recapture.inpage.cjs');
//   await rc({ context, slugs, pairs, concurrency: 3 });
//
// Rules this file keeps:
// - never more than 3 pages open at once (the cloud browser wedges above that),
// - every page is closed in a `finally` block, even when it froze,
// - the pass stops on its own budget and reports how many slugs are left.
// Progress lands in tools/ingest/out/recapture-done.json. Shots are PNG;
// `node tools/ingest/capture.mjs --convert` turns them into WebP.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const SHOTS = path.join(REPO, 'public/shots');
const DONE = path.join(OUT, 'recapture-done.json');
const MAX_PAGES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let doneFile = DONE;

function loadDone() {
  try {
    return new Set(JSON.parse(fs.readFileSync(doneFile, 'utf8')));
  } catch {
    return new Set();
  }
}

function saveDone(set) {
  fs.writeFileSync(doneFile, `${JSON.stringify([...set].sort(), null, 1)}\n`);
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
          best = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        }
      }
      if (!best) {
        const canvas = document.querySelector('canvas');
        if (canvas) {
          const box = canvas.getBoundingClientRect();
          if (box.width > 100 && box.height > 100) {
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          }
        }
      }
      return best;
    }).catch(() => null);
    if (!spot) return false;
    await tab.mouse.click(spot.x, spot.y).catch(() => {});
    await tab.keyboard.press('Enter').catch(() => {});
    await sleep(600);
  }
  return true;
}

module.exports = async function recapture({
  context,
  slugs,
  pairs,
  concurrency = MAX_PAGES,
  budgetMs = 85000,
  doneFile: file,
}) {
  if (file) doneFile = path.join(OUT, file);
  const games = JSON.parse(fs.readFileSync(path.join(REPO, 'data/games.json'), 'utf8'));
  const byslug = new Map(games.map((g) => [g.slug, g]));
  // `pairs` covers candidates that are not in the catalogue yet.
  for (const p of pairs ?? []) byslug.set(p.slug, { slug: p.slug, playUrl: p.url });

  const done = loadDone();
  const queue = slugs.filter((s) => !done.has(s) && byslug.has(s));
  const started = Date.now();
  const report = [];
  let cursor = 0;
  const workers = Math.max(1, Math.min(concurrency, MAX_PAGES, queue.length));

  async function worker() {
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const slug = queue[cursor];
      cursor += 1;
      const game = byslug.get(slug);
      let tab = null;
      try {
        tab = await context.newPage();
        tab.on('dialog', (d) => d.dismiss().catch(() => {}));
        await tab.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 9000 });
        await sleep(1500);
        await pressStart(tab);
        await sleep(4000);
        await tab.screenshot({ path: path.join(SHOTS, `${slug}.png`), timeout: 6000 });
        report.push({ slug, ok: true });
      } catch (error) {
        report.push({ slug, ok: false, error: String(error.message || error).slice(0, 80) });
      } finally {
        // Always close: a page left open is what wedged the browser before.
        if (tab) {
          await Promise.race([tab.close().catch(() => {}), sleep(3000)]);
        }
      }
      done.add(slug);
      if (report.length % 10 === 0) saveDone(done);
    }
  }

  await Promise.all(Array.from({ length: workers }, worker));
  saveDone(done);
  return {
    requested: slugs.length,
    left: queue.length - report.length,
    ok: report.filter((r) => r.ok).length,
    failed: report.filter((r) => !r.ok).length,
    done: done.size,
    openPages: context.pages().length,
  };
};
