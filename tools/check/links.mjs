// Re-check every play URL in the catalogue.
// Usage: node tools/check/links.mjs
// Writes tools/check/out/links-report.json (full detail) and data/links.json
// (the small summary the About page reads).

import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

async function once(url, method = '-sIL') {
  try {
    const { stdout } = await run('curl', [method, '--max-time', '20', '-A', UA, url], { maxBuffer: 1024 * 1024 });
    const codes = [...stdout.matchAll(/^HTTP\/[\d.]+ (\d{3})/gm)].map((m) => Number(m[1]));
    const status = codes.find((c) => c >= 200 && c < 400) ?? codes[codes.length - 1] ?? 0;
    return { ok: codes.some((c) => c >= 200 && c < 400), status };
  } catch (error) {
    return { ok: false, status: 0, error: String(error.message ?? error).slice(0, 80) };
  }
}

/**
 * These hosts answer 405 to every automated request but load fine in a browser.
 * Each was opened once in Playwright and a play screen was seen; the note says so.
 */
export const BROWSER_ONLY = {
  beerplop: '405 to curl, loads in a browser: speed picker then the idle field',
  pychess: '405 to curl, loads in a browser: lobby with PLAY, PUZZLES, LEARN',
  'still-time': '403 to curl (Cloudflare check), loads in a browser: title screen with PLAY, ROOMS, SOUND, MUSIC',
  home: '403 or 429 to curl at times, loads in a browser: Another Home page with the play field',
  'renpy-match3': '403 to curl, loads in a browser: Ren\'Py Match3 with the player frame',
};

/** itch.io and a few hosts answer 429 when a run hits them hard, so retry once. */
async function check(url) {
  const first = await once(url);
  if (first.ok) return first;
  // Many hosts refuse HEAD (401, 403, 405), so always ask again with a GET
  // before calling a link dead.
  const get = await once(url, '-sL');
  if (get.ok) return get;
  const limited = first.status === 429 || get.status === 429;
  if (first.status === 0 || get.status === 0 || limited) {
    await new Promise((r) => setTimeout(r, 3000));
    const second = await once(url, '-sL');
    return second.ok ? second : { ...second, rateLimited: second.status === 429 && limited };
  }
  return get.status ? get : first;
}

async function main() {
  const all = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  // --only <file.json> checks just the slugs listed there, for a new batch.
  // A partial run never writes data/links.json, which the About page reads.
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg
    ? new Set(JSON.parse(fs.readFileSync(onlyArg.slice('--only='.length), 'utf8')).map((item) => (typeof item === 'string' ? item : item.slug)))
    : null;
  const games = only ? all.filter((game) => only.has(game.slug)) : all;
  const results = new Array(games.length);
  let cursor = 0;

  async function worker() {
    while (cursor < games.length) {
      const index = cursor;
      cursor += 1;
      const game = games[index];
      const { ok, status, rateLimited } = await check(game.playUrl);
      const note = BROWSER_ONLY[game.slug];
      results[index] = {
        slug: game.slug,
        playUrl: game.playUrl,
        ok: ok || Boolean(note),
        status,
        rateLimited: Boolean(rateLimited),
        ...(note ? { browserOnly: note } : {}),
      };
    }
  }

  await Promise.all(Array.from({ length: 10 }, worker));

  // A second, slower pass picks up links that timed out or met a rate limit
  // while ten workers were busy (itch.io does this after a few dozen pages).
  let slow = 0;
  async function slower() {
    while (slow < results.length) {
      const index = slow;
      slow += 1;
      const r = results[index];
      if (r.ok) continue;
      await new Promise((res) => setTimeout(res, 900));
      let again = await once(r.playUrl, '-sL');
      if (!again.ok) {
        await new Promise((res) => setTimeout(res, 2000));
        again = await once(r.playUrl, '-sL');
      }
      if (again.ok) {
        r.ok = true;
        r.status = again.status;
        r.rateLimited = false;
      } else if (again.status === 429) {
        r.rateLimited = true;
      } else if (again.status !== 0) {
        r.status = again.status;
      }
    }
  }
  await Promise.all(Array.from({ length: 2 }, slower));

  const dead = results.filter((r) => !r.ok && !r.rateLimited);
  const limited = results.filter((r) => r.rateLimited);
  const checkedAt = new Date().toISOString();
  fs.mkdirSync('tools/check/out', { recursive: true });
  fs.writeFileSync('tools/check/out/links-report.json', `${JSON.stringify({ checkedAt, total: games.length, dead, results }, null, 1)}\n`);
  if (!only) {
    fs.writeFileSync(
      'data/links.json',
      `${JSON.stringify({ checkedAt, total: games.length, live: games.length - dead.length, dead: dead.map((d) => d.slug) }, null, 2)}\n`,
    );
  }

  console.log(`${only ? 'new games only: ' : ''}checked ${games.length}, live ${games.length - dead.length}, dead ${dead.length}, rate limited ${limited.length}`);
  for (const item of dead.slice(0, 20)) console.log(`  dead: ${item.slug} (${item.status}) ${item.playUrl}`);
  if (dead.length > 20) console.log(`  ... and ${dead.length - 20} more in tools/check/out/links-report.json`);
}

main();
