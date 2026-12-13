// Ask every game page whether it allows framing, once, and write the answer.
//
// Usage: node tools/ingest/frame-audit.mjs [--limit N] [--only slug]
//
// Reads data/games.json, fetches each play URL with curl, and reads
// X-Frame-Options and Content-Security-Policy: frame-ancestors. Writes
// data/frames.json: { slug: "allowed" | "blocked" | "unknown" }.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const OUT = 'data/frames.json';
const CONCURRENCY = 24;

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const LIMIT = Number(arg('--limit', Infinity));
const ONLY = arg('--only', '');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** One answer from the headers a browser would enforce. */
function decide(headers) {
  const xfo = (headers.match(/^x-frame-options:.*$/gim) ?? []).join(' ').toLowerCase();
  const csp = (headers.match(/^content-security-policy:.*$/gim) ?? []).join(' ').toLowerCase();

  if (/frame-ancestors/.test(csp)) {
    const value = csp.slice(csp.indexOf('frame-ancestors') + 'frame-ancestors'.length).split(';')[0].trim();
    if (/(^|\s)'none'/.test(value)) return 'blocked';
    if (/(^|\s)'self'/.test(value) && !/\*/.test(value)) return 'blocked';
    if (/\*/.test(value) || /https?:/.test(value)) return 'allowed';
    return 'blocked';
  }
  if (/deny/.test(xfo)) return 'blocked';
  if (/sameorigin/.test(xfo)) return 'blocked';
  if (/allowall/.test(xfo)) return 'allowed';
  return 'allowed';
}

async function ask(url) {
  try {
    const { stdout } = await run(
      'curl',
      ['-sIL', '--max-time', '12', '-A', UA, url],
      { maxBuffer: 2 * 1024 * 1024 },
    );
    const codes = [...stdout.matchAll(/^HTTP\/[\d.]+ (\d{3})/gm)].map((m) => Number(m[1]));
    if (!codes.some((c) => c >= 200 && c < 400)) return 'unknown';
    return decide(stdout);
  } catch {
    return 'unknown';
  }
}

async function main() {
  const games = readJson('data/games.json', []);
  const previous = readJson(OUT, {});
  const todo = games
    .filter((g) => (ONLY ? g.slug === ONLY : true))
    .filter((g) => !previous[g.slug])
    .slice(0, Number.isFinite(LIMIT) ? LIMIT : undefined);

  console.log(`games ${games.length}, already known ${Object.keys(previous).length}, to ask ${todo.length}`);
  const result = { ...previous };
  let cursor = 0;
  let done = 0;

  async function worker() {
    while (cursor < todo.length) {
      const game = todo[cursor];
      cursor += 1;
      result[game.slug] = await ask(game.playUrl);
      done += 1;
      if (done % 100 === 0) {
        fs.writeFileSync(OUT, `${JSON.stringify(result, null, 1)}\n`);
        console.log(`asked ${done}/${todo.length}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(OUT, `${JSON.stringify(sorted, null, 1)}\n`);
  const counts = Object.values(sorted).reduce((acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }), {});
  console.log('written', OUT, counts);
}

main();
