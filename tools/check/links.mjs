// Re-check every play URL in the catalogue.
// Usage: node tools/check/links.mjs
// Writes tools/check/out/links-report.json (full detail) and data/links.json
// (the small summary the About page reads).

import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

async function check(url) {
  try {
    const { stdout } = await run('curl', ['-sIL', '--max-time', '20', '-A', UA, url], { maxBuffer: 1024 * 1024 });
    const codes = [...stdout.matchAll(/^HTTP\/[\d.]+ (\d{3})/gm)].map((m) => Number(m[1]));
    const status = codes.find((c) => c >= 200 && c < 400) ?? codes[codes.length - 1] ?? 0;
    const ok = codes.some((c) => c >= 200 && c < 400);
    return { ok, status };
  } catch (error) {
    return { ok: false, status: 0, error: String(error.message ?? error).slice(0, 80) };
  }
}

async function main() {
  const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
  const results = new Array(games.length);
  let cursor = 0;

  async function worker() {
    while (cursor < games.length) {
      const index = cursor;
      cursor += 1;
      const game = games[index];
      const { ok, status } = await check(game.playUrl);
      results[index] = { slug: game.slug, playUrl: game.playUrl, ok, status };
    }
  }

  await Promise.all(Array.from({ length: 10 }, worker));

  const dead = results.filter((r) => !r.ok);
  const checkedAt = new Date().toISOString();
  fs.mkdirSync('tools/check/out', { recursive: true });
  fs.writeFileSync('tools/check/out/links-report.json', `${JSON.stringify({ checkedAt, total: games.length, dead, results }, null, 1)}\n`);
  fs.writeFileSync(
    'data/links.json',
    `${JSON.stringify({ checkedAt, total: games.length, live: games.length - dead.length, dead: dead.map((d) => d.slug) }, null, 2)}\n`,
  );

  console.log(`checked ${games.length}, live ${games.length - dead.length}, dead ${dead.length}`);
  for (const item of dead.slice(0, 20)) console.log(`  dead: ${item.slug} (${item.status}) ${item.playUrl}`);
  if (dead.length > 20) console.log(`  ... and ${dead.length - 20} more in tools/check/out/links-report.json`);
}

main();
