// Emulator capture mode for archive.org items.
// Usage, inside the browser:
//   const emu = require('/workspace/chats/<id>/tools/ingest/capture-emulator.inpage.cjs');
//   await emu({ context, games: [{ slug, playUrl }], concurrency: 1, gapMs: 3000 });
//
// The embed page puts a start screen over the machine: <a id="jsmessSS"
// class="js-emulation-emulate">, the green power button. Click it once, wait up
// to 40 s for the machine to draw a frame bigger than the 300x150 placeholder,
// then send up to four keys three seconds apart and take a shot after each.
// A click in the middle of the canvas follows the second key, because some games
// wait for the mouse. Pressing stops as soon as the frame changed twice, and the
// last frame is the one kept.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SHOTS = path.resolve('public/shots');
const DONE = path.resolve('tools/ingest/out/capture3-done.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadDone() {
  return fs.existsSync(DONE) ? JSON.parse(fs.readFileSync(DONE, 'utf8')) : {};
}

async function shoot(page) {
  const canvas = await page.$('canvas');
  return canvas ? canvas.screenshot({ type: 'png' }) : page.screenshot({ type: 'png' });
}

/** Share of sampled bytes that differ between two frames. */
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

module.exports = async function captureEmulator({ context, games, concurrency = 1, gapMs = 3000, budgetMs = 240000, note = '' }) {
  const done = loadDone();
  const queue = games.filter((g) => !done[g.slug]);
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    const page = await context.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const game = queue[cursor];
      cursor += 1;
      if (gapMs) await sleep(gapMs);
      try {
        await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(4000);
        await page.evaluate(() => {
          const el = document.querySelector('#jsmessSS, .js-emulation-emulate, .js-emulation-start');
          if (el) el.click();
        });
        await page.waitForTimeout(2000);
        if (await page.evaluate(() => Boolean(document.querySelector('#jsmessSS, .js-emulation-emulate')))) {
          await page.evaluate(() => document.querySelector('#jsmessSS, .js-emulation-emulate')?.click());
        }

        let booted = false;
        for (let i = 0; i < 40; i += 1) {
          const area = await page.evaluate(() => {
            const c = document.querySelector('canvas');
            return c ? c.width * c.height : 0;
          });
          if (area > 300 * 150) { booted = true; break; }
          await page.waitForTimeout(1000);
        }
        if (!booted) {
          report.push({ slug: game.slug, status: 'menu', reason: 'no boot' });
          done[game.slug] = 'no boot';
          fs.writeFileSync(DONE, `${JSON.stringify(done, null, 1)}\n`);
          continue;
        }

        await sleep(2500);
        let previous = await shoot(page);
        let frame = previous;
        let changes = 0;
        let keys = 0;
        for (let i = 0; i < 4; i += 1) {
          await page.keyboard.press(i === 1 ? 'Space' : 'Enter').catch(() => {});
          keys += 1;
          if (keys === 2) {
            const box = await page.locator('canvas').first().boundingBox().catch(() => null);
            if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
          }
          await page.waitForTimeout(3000);
          const next = await shoot(page);
          if ((await changed(frame, next)) > 0.002) changes += 1;
          frame = next;
          if (changes >= 2) break;
        }

        await sharp(frame).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(SHOTS, `${game.slug}.webp`));
        const status = changes >= 1 ? 'emulator' : 'still a setup screen';
        report.push({ slug: game.slug, status: changes >= 2 ? 'emulator' : status, changes, keys });
        done[game.slug] = changes >= 1 ? 'emulator' : 'still a setup screen';
        fs.writeFileSync(DONE, `${JSON.stringify(done, null, 1)}\n`);
      } catch (error) {
        report.push({ slug: game.slug, status: 'menu', reason: 'loads forever', error: String(error.message || error).slice(0, 60) });
        done[game.slug] = 'loads forever';
        fs.writeFileSync(DONE, `${JSON.stringify(done, null, 1)}\n`);
      }
    }
    await page.close().catch(() => {});
  }

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker));
  const moved = report.filter((r) => r.status === 'emulator').length;
  return { note, queued: queue.length, requested: games.length, moved, report };
};
