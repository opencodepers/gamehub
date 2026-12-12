// Capture a screenshot for every verified game that has none yet.
//
// Two modes:
//   1. Local: if `playwright` is installed, this script drives Chromium itself.
//   2. Hosted: otherwise it writes out/capture-queue.json. The browser runner
//      (tools/ingest/capture.inpage.js) reads that file inside the chat
//      workspace and writes public/shots/<slug>.png, then this script's
//      `--convert` step turns the PNGs into 880x495 WebP.
//
// Usage:
//   node tools/ingest/capture.mjs            # plan, or run locally when possible
//   node tools/ingest/capture.mjs --convert  # PNG -> WebP, rejects blank frames

import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const SHOTS = 'public/shots';

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return null;
  }
}

function readVerified() {
  return JSON.parse(fs.readFileSync(path.join(OUT, 'verified.json'), 'utf8'));
}

function games() {
  return JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
}

const CLICK_TEXT = [/play now/i, /start game/i, /^start$/i, /^play$/i, /new game/i, /continue/i, /enter/i, /dive in/i, /classic/i, /accept/i, /agree/i];
const BANNER_TEXT = [/accept/i, /agree/i, /got it/i, /allow all/i, /consent/i];

/** Click past a consent banner, then past a start menu. */
async function enter(page) {
  for (const re of BANNER_TEXT) {
    const button = page.getByRole('button', { name: re }).first();
    if (await button.count().catch(() => 0)) {
      await button.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(500);
      break;
    }
  }
  for (const re of CLICK_TEXT) {
    const button = page.getByRole('button', { name: re }).first();
    if (await button.count().catch(() => 0)) {
      await button.click({ timeout: 2500 }).catch(() => {});
      await page.waitForTimeout(1500);
      break;
    }
  }
  await page.mouse.click(640, 400).catch(() => {});
}

async function local(playwright) {
  const { chromium } = playwright;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const done = new Set(fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS).map((f) => f.replace(/\.\w+$/, '')) : []);
  const todo = readVerified().filter((g) => !done.has(g.slug));
  let captured = 0;

  for (const game of todo) {
    try {
      await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 12000 });
      await page.waitForTimeout(2000);
      await enter(page);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: path.join(SHOTS, `${game.slug}.png`), timeout: 10000 });
      captured += 1;
    } catch {
      console.error(`capture failed: ${game.slug}`);
    }
  }
  await browser.close();
  console.log(`captured: ${captured}`);
}

async function convert() {
  const sharp = (await import('sharp')).default;
  const pngs = fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png'));
  const rejects = [];
  for (const file of pngs) {
    const slug = file.replace(/\.png$/, '');
    const buffer = await sharp(path.join(SHOTS, file)).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toBuffer();
    const stats = await sharp(buffer).stats();
    const mean = stats.channels.reduce((sum, c) => sum + c.mean, 0) / stats.channels.length;
    const spread = Math.max(...stats.channels.map((c) => c.mean)) - Math.min(...stats.channels.map((c) => c.mean));
    if (mean < 12 || spread < 3) {
      rejects.push({ slug, reason: `blank frame (mean ${Math.round(mean)}, spread ${Math.round(spread)})` });
      fs.unlinkSync(path.join(SHOTS, file));
      continue;
    }
    fs.writeFileSync(path.join(SHOTS, `${slug}.webp`), buffer);
    fs.unlinkSync(path.join(SHOTS, file));
  }
  const file = path.join(OUT, 'capture-rejects.json');
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  fs.writeFileSync(file, `${JSON.stringify([...prev, ...rejects], null, 1)}\n`);
  console.log(`converted: ${pngs.length - rejects.length}, blank: ${rejects.length}`);
}

async function plan() {
  const done = new Set(fs.existsSync(SHOTS) ? fs.readdirSync(SHOTS).map((f) => f.replace(/\.\w+$/, '')) : []);
  const known = new Set(games().map((g) => g.slug));
  const todo = readVerified()
    .filter((g) => !done.has(g.slug) && !known.has(g.slug))
    .map((g) => ({ slug: g.slug, url: g.playUrl, name: g.name }));
  fs.writeFileSync(path.join(OUT, 'capture-queue.json'), `${JSON.stringify(todo, null, 1)}\n`);
  console.log(`queue: ${todo.length} games`);
  console.log('No local playwright. Run tools/ingest/capture.inpage.js in the browser runner, then --convert.');
}

async function main() {
  if (process.argv.includes('--convert')) return convert();
  if (process.argv.includes('--plan')) return plan();
  const playwright = await loadPlaywright();
  if (playwright) return local(playwright);
  return plan();
}

main();
