// First-frame screenshots for verified candidates. Runs inside preview_playwright:
//
//   const grab = require('<repo>/tools/ingest/capture2.inpage.cjs');
//   await grab({ context, pairs: [{ slug, url }], concurrency: 3 });
//
// Rules this file keeps:
// - never more than 3 pages open at once (the cloud browser wedges above that),
// - every page is closed in a `finally` block, even when it froze,
// - the pass stops on its own budget and reports how many pairs are left.
// Shots land as PNG; `node tools/ingest/capture.mjs --convert` makes the WebP.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const SHOTS = path.join(REPO, 'public/shots');
const DONE = path.join(OUT, 'capture2-done.json');
const MAX_PAGES = 3;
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

module.exports = async function grab({
  context,
  pairs,
  concurrency = MAX_PAGES,
  budgetMs = 85000,
  click = false,
  waitMs = 4000,
}) {
  const done = loadDone();
  const queue = pairs.filter((p) => !done.has(p.slug));
  const started = Date.now();
  const report = [];
  let cursor = 0;
  const workers = Math.max(1, Math.min(concurrency, MAX_PAGES, queue.length));

  async function worker() {
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const item = queue[cursor];
      cursor += 1;
      let tab = null;
      try {
        tab = await context.newPage();
        tab.on('dialog', (d) => d.dismiss().catch(() => {}));
        await tab.goto(item.url, { waitUntil: 'domcontentloaded', timeout: 12000 });
        await sleep(1500);
        if (click) {
          await tab.evaluate(() => {
            const wordy = (el) => {
              const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
              return text.length > 0 && text.length < 40 && /[a-z]{3,}/i.test(text);
            };
            const nodes = [...document.querySelectorAll('button, a, [role="button"], input[type="submit"]')];
            let best = null;
            let area = 0;
            for (const el of nodes) {
              const box = el.getBoundingClientRect();
              const size = box.width * box.height;
              if (size < 600 || size > innerWidth * innerHeight * 0.9) continue;
              if (!wordy(el) && el.tagName !== 'BUTTON') continue;
              if (size > area) {
                area = size;
                best = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
              }
            }
            return best;
          }).then(async (spot) => {
            if (!spot) return;
            await tab.mouse.click(spot.x, spot.y).catch(() => {});
            await tab.keyboard.press('Enter').catch(() => {});
          }).catch(() => {});
          await sleep(waitMs);
        }
        await tab.screenshot({ path: path.join(SHOTS, `${item.slug}.png`), timeout: 7000 });
        report.push({ slug: item.slug, ok: true });
      } catch (error) {
        report.push({ slug: item.slug, ok: false, error: String(error.message || error).slice(0, 70) });
      } finally {
        // Always close: a page left open is what wedged the browser before.
        if (tab) {
          await Promise.race([tab.close().catch(() => {}), sleep(3000)]);
        }
      }
      done.add(item.slug);
      if (report.length % 10 === 0) saveDone(done);
    }
  }

  await Promise.all(Array.from({ length: workers }, worker));
  saveDone(done);
  return {
    requested: pairs.length,
    left: queue.length - report.length,
    ok: report.filter((r) => r.ok).length,
    failed: report.filter((r) => !r.ok).length,
    done: done.size,
    openPages: context.pages().length,
  };
};
