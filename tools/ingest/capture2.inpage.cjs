// First-frame screenshots for freshly verified candidates.
// Runs inside preview_playwright:
//   const grab = require('<repo>/tools/ingest/capture2.inpage.cjs');
//   await grab({ context, pairs: [{ slug, url }], concurrency: 3 });
//
// Tabs are reused per worker and closed when the browser starts to fill up,
// because a frozen page ignores close() and a page per game floods the browser.
// Shots land as PNG; `node tools/ingest/capture.mjs --convert` makes the WebP.

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'tools/ingest/out');
const SHOTS = path.join(REPO, 'public/shots');
const DONE = path.join(OUT, 'capture2-done.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadDone() {
  try {
    return new Set(JSON.parse(fs.readFileSync(DONE, 'utf8')));
  } catch {
    return new Set();
  }
}

module.exports = async function grab({ context, pairs, concurrency = 3, budgetMs = 85000 }) {
  const done = loadDone();
  const queue = pairs.filter((p) => !done.has(p.slug));
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    let tab = null;
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const item = queue[cursor];
      cursor += 1;
      try {
        if (!tab) {
          tab = await context.newPage();
          // Jam games pop alert() on load; an unhandled dialog kills the run.
          tab.on('dialog', (d) => d.dismiss().catch(() => {}));
        }
        await tab.goto(item.url, { waitUntil: 'domcontentloaded', timeout: 12000 });
        await sleep(1500);
        await tab.screenshot({ path: path.join(SHOTS, `${item.slug}.png`), timeout: 7000 });
        report.push({ slug: item.slug, ok: true });
      } catch (error) {
        report.push({ slug: item.slug, ok: false, error: String(error.message || error).slice(0, 70) });
        if (tab) tab.close().catch(() => {});
        tab = null;
      }
      done.add(item.slug);
      if (context.pages().length > 6) {
        if (tab) tab.close().catch(() => {});
        tab = null;
      }
      if (report.length % 10 === 0) fs.writeFileSync(DONE, `${JSON.stringify([...done].sort(), null, 1)}\n`);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  fs.writeFileSync(DONE, `${JSON.stringify([...done].sort(), null, 1)}\n`);
  return {
    requested: pairs.length,
    left: queue.length - report.length,
    ok: report.filter((r) => r.ok).length,
    failed: report.filter((r) => !r.ok).length,
    done: done.size,
  };
};
