// Measure both click rules on the labelled pictures: the old rule compares
// the middle of the picture after a click, the wider rule compares a 64 by 64
// grey thumbnail of the whole picture. One row per labelled page, written at
// once so a stopped run keeps what it measured.
//
//   node tools/ingest/click-measure.mjs --minutes=30 --limit=80
//
// Needs the browser libraries (LD_LIBRARY_PATH, PLAYWRIGHT_SKIP_VALIDATE...).
import fs from 'node:fs';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { centreDifference, wholeDifference, FRAME_SHAPE } from './frame-score.mjs';
import { clickCanvas } from './click.mjs';

const OUT = 'data/click-measure.json';
const FRESH_AFTER = 20;
const arg = (name, fallback) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const minutes = Number(arg('minutes', '30'));
const limit = Number(arg('limit', '80'));
const deadline = minutes ? Date.now() + minutes * 60000 : 0;

const labels = JSON.parse(fs.readFileSync('data/frame-labels.json', 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const cache = JSON.parse(fs.readFileSync('tools/ingest/out/bulk-cache.json', 'utf8'));
const urlOf = new Map(games.map((game) => [game.slug, game.playUrl]));
for (const row of Object.values(cache.repos)) {
  const slug = String(row.playUrl ?? '').split('/').filter(Boolean).pop();
  if (slug && row.playUrl && !urlOf.has(slug)) urlOf.set(slug, row.playUrl);
  if (row.capture?.slug && row.capture.demo && !urlOf.has(row.capture.slug)) urlOf.set(row.capture.slug, row.capture.demo);
}

const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
const seen = new Set(done.map((row) => row.slug));
const todo = labels
  .map((entry) => ({ slug: entry.slug, label: entry.label, url: entry.page || urlOf.get(entry.slug) || '' }))
  .filter((entry) => /^https:\/\//.test(entry.url) && !seen.has(entry.slug))
  .slice(0, limit);
console.log(`click-measure: ${todo.length} pages to measure, ${done.length} already done`);

const LAUNCH = {
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  timeout: 25000,
};
let browser = await chromium.launch(LAUNCH);
let onBrowser = 0;
let measured = 0;

for (const entry of todo) {
  if (deadline && Date.now() > deadline) {
    console.log(`click-measure: wall clock reached after ${measured} pages`);
    break;
  }
  let page;
  try {
    page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    page.setDefaultTimeout(4000);
    // A page gets 45 seconds, the same cap the capture uses, so one heavy
    // page cannot hold the run.
    const cap = setTimeout(() => void page?.close().catch(() => {}), 45000);
    try {
      await page.goto(entry.url, { waitUntil: 'commit', timeout: 9000 });
      await page.waitForTimeout(5200);
      const frames = [];
      const start = Date.now();
      for (const at of [0, 1800, 3600]) {
        if (at > 0) {
          await clickCanvas(page);
          const wait = at - (Date.now() - start);
          if (wait > 0) await page.waitForTimeout(wait);
        }
        const png = await page.screenshot({ type: 'png', timeout: 12000 });
        const { data } = await sharp(png)
          .resize(FRAME_SHAPE.W, FRAME_SHAPE.H, { fit: 'cover' })
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        frames.push(data);
      }
      clearTimeout(cap);
      const row = {
        slug: entry.slug,
        label: entry.label,
        url: entry.url,
        centreStart: Number(centreDifference(frames[0], frames[1]).toFixed(4)),
        centreKeep: Number(centreDifference(frames[1], frames[2]).toFixed(4)),
        wholeStart: Number(wholeDifference(frames[0], frames[1]).toFixed(4)),
        wholeKeep: Number(wholeDifference(frames[1], frames[2]).toFixed(4)),
        at: new Date().toISOString(),
      };
      done.push(row);
      measured += 1;
      fs.writeFileSync(OUT, `${JSON.stringify(done, null, 1)}\n`);
    } finally {
      clearTimeout(cap);
    }
    const row = {
      slug: entry.slug,
      label: entry.label,
      url: entry.url,
      centreStart: Number(centreDifference(frames[0], frames[1]).toFixed(4)),
      centreKeep: Number(centreDifference(frames[1], frames[2]).toFixed(4)),
      wholeStart: Number(wholeDifference(frames[0], frames[1]).toFixed(4)),
      wholeKeep: Number(wholeDifference(frames[1], frames[2]).toFixed(4)),
      at: new Date().toISOString(),
    };
    done.push(row);
    measured += 1;
    fs.writeFileSync(OUT, `${JSON.stringify(done, null, 1)}\n`);
  } catch (error) {
    console.log(`skip ${entry.slug}: ${String(error?.message ?? error).slice(0, 50)}`);
  } finally {
    if (page) await Promise.race([page.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 6000))]);
    onBrowser += 1;
    // A fresh browser on purpose after twenty pages.
    if (onBrowser >= FRESH_AFTER) {
      onBrowser = 0;
      await browser.close().catch(() => {});
      browser = await chromium.launch(LAUNCH);
      console.log(`click-measure: fresh browser after ${FRESH_AFTER} pages`);
    }
  }
}

await browser.close().catch(() => {});
console.log(`click-measure: measured ${measured} pages, total ${done.length}`);
