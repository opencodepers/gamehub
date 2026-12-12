// Browser runner for the capture step. The chat browser sandbox calls this:
//
//   const capture = require('<repo>/tools/ingest/capture.inpage.cjs');
//   await capture({ page, start: 0, size: 10 });
//
// Each game gets a fresh tab so a frozen page cannot block the run. The tab is
// closed after the shot. Writes public/shots/<slug>.png.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const SHOTS = path.join(ROOT, 'public/shots');
const QUEUE = path.join(ROOT, 'tools/ingest/out/capture-queue.json');

const BANNERS = [/accept/i, /agree/i, /got it/i, /allow all/i];
const START = [/play now/i, /start game/i, /^start$/i, /^play$/i, /new game/i, /continue/i, /dive in/i, /classic/i];

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('timeout'), ms))]);

async function clickText(tab, patterns) {
  for (const re of patterns) {
    const button = tab.getByRole('button', { name: re }).first();
    const count = await withTimeout(button.count().catch(() => 0), 1500);
    if (count > 0) {
      await withTimeout(button.click({ timeout: 2000 }).catch(() => {}), 2500);
      await tab.waitForTimeout(600);
      return true;
    }
  }
  return false;
}

async function shoot(tab, url, slug) {
  await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 6000 });
  await tab.waitForTimeout(600);
  await tab.mouse.click(640, 420).catch(() => {});
  await tab.waitForTimeout(900);
  await tab.screenshot({ path: path.join(SHOTS, `${slug}.png`), timeout: 5000 });
}

async function tidy(context) {
  const pages = context.pages();
  for (const tab of pages.slice(1)) {
    tab.close().catch(() => {});
  }
  return pages[0];
}

module.exports = async function capture({ context, start = 0, size = 10 }) {
  const keeper = await tidy(context);
  const queue = JSON.parse(fs.readFileSync(QUEUE, 'utf8'));
  const slice = queue.slice(start, start + size);
  const done = new Set(fs.readdirSync(SHOTS).map((f) => f.replace(/\.\w+$/, '')));
  for (const name of ['capture-rejects.json', 'capture-fails.json']) {
    const file = path.join(ROOT, 'tools/ingest/out', name);
    if (!fs.existsSync(file)) continue;
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const item of list) done.add(typeof item === 'string' ? item : item.slug);
  }
  const failsSeen = [];
  const result = [];

  const started = Date.now();

  for (const game of slice) {
    if (Date.now() - started > 88000) {
      result.push('stopped');
      break;
    }
    if (done.has(game.slug)) {
      result.push(`${game.slug}:skip`);
      continue;
    }
    const tab = await context.newPage();
    try {
      const outcome = await withTimeout(shoot(tab, game.url, game.slug), 9000);
      result.push(outcome === 'timeout' ? `${game.slug}:slow` : game.slug);
    } catch (error) {
      failsSeen.push(game.slug);
      result.push(`${game.slug}:fail`);
    } finally {
      if (result[result.length - 1]?.endsWith(':fail') || result[result.length - 1]?.endsWith(':slow')) {
        failsSeen.push(game.slug);
      }
      // A frozen renderer can hold close() forever, so do not wait for it.
      void tab.close().catch(() => {});
    }
  }

  const failFile = path.join(ROOT, 'tools/ingest/out', 'capture-fails.json');
  const prev = fs.existsSync(failFile) ? JSON.parse(fs.readFileSync(failFile, 'utf8')) : [];
  fs.writeFileSync(failFile, JSON.stringify([...new Set([...prev, ...failsSeen])], null, 1));

  await tidy(context);
  if (keeper) await keeper.bringToFront().catch(() => {});

  return { start, took: result.length, result };
};
