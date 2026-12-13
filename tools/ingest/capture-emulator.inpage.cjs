// Emulator capture mode for archive.org items.
// Usage, inside the browser:
//   const emu = require('/workspace/chats/<id>/tools/ingest/capture-emulator.inpage.cjs');
//   await emu({ context, games: [{ slug, playUrl }], concurrency: 1, gapMs: 3000 });
//
// The embed page puts a start screen over the machine: <a id="jsmessSS"
// class="js-emulation-emulate">, the green power button. Click it once, wait up
// to 40 s for the machine to draw a frame bigger than the 300x150 placeholder,
// press one key to leave the DOS or sound setup screen, wait 3 s, then shoot the
// canvas itself, so the archive's page chrome never lands in the image.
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
  const buffer = canvas ? await canvas.screenshot({ type: 'png' }) : await page.screenshot({ type: 'png' });
  return buffer;
}

/** True when two frames differ: a still title screen does not count as play. */
async function differs(a, b) {
  const [x, y] = await Promise.all([sharp(a).raw().toBuffer(), sharp(b).raw().toBuffer()]);
  if (x.length !== y.length) return true;
  let diff = 0;
  for (let i = 0; i < x.length; i += 997) if (x[i] !== y[i]) diff += 1;
  return diff / (x.length / 997) > 0.002;
}

module.exports = async function captureEmulator({ context, games, concurrency = 1, gapMs = 3000, budgetMs = 240000, note = '' }) {
  const done = loadDone();
  const queue = games.filter((g) => !done[g.slug]);
  const started = Date.now();
  const report = [];
  let cursor = 0;

  async function worker() {
    let page = await context.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    while (cursor < queue.length && Date.now() - started < budgetMs) {
      const game = queue[cursor];
      cursor += 1;
      if (gapMs) await sleep(gapMs);
      try {
        await page.goto(game.playUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(4000);
        // The start control is the archive's power button. Click it, and click
        // again if it is still there after two seconds.
        const clicked = await page.evaluate(() => {
          const el = document.querySelector('#jsmessSS, .js-emulation-emulate, .js-emulation-start');
          if (!el) return false;
          el.click();
          return true;
        });
        await page.waitForTimeout(2000);
        if (await page.evaluate(() => Boolean(document.querySelector('#jsmessSS, .js-emulation-emulate')))) {
          await page.evaluate(() => document.querySelector('#jsmessSS, .js-emulation-emulate')?.click());
        }

        // Wait for the machine: the canvas starts at 300x150 and grows on boot.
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
          report.push({ slug: game.slug, status: 'menu', reason: 'no boot', clicked });
          done[game.slug] = 'no boot';
          fs.writeFileSync(DONE, `${JSON.stringify(done, null, 1)}\n`);
          continue;
        }

        await sleep(2500);
        const before = await shoot(page);
        await page.keyboard.press('Enter').catch(() => {});
        await page.waitForTimeout(3000);
        const after = await shoot(page);

        await sharp(after).resize(880, 495, { fit: 'cover' }).webp({ quality: 82 }).toFile(path.join(SHOTS, `${game.slug}.webp`));
        const moved = await differs(before, after);
        report.push({ slug: game.slug, status: moved ? 'emulator' : 'menu', reason: moved ? '' : 'still a setup screen', clicked });
        done[game.slug] = moved ? 'emulator' : 'still a setup screen';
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
