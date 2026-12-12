// Filter harvested candidates down to real, live web builds.
// Usage: node tools/ingest/filter.mjs [--limit N]
// Writes out/verified.json and out/rejects.json.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LICENCES, normaliseLicence } from './harvest.mjs';

const run = promisify(execFile);
const OUT = 'tools/ingest/out';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const REPO_HOSTS = /^(https?:\/\/)?(www\.)?(github\.com|gitlab\.com|bitbucket\.org|sourceforge\.net|codeberg\.org|npmjs\.com)\//;

const suffixArg = process.argv.indexOf('--suffix');
const suffix = suffixArg > -1 ? process.argv[suffixArg + 1] : '';
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) : Infinity;

function clean(url) {
  return url.trim().replace(/\/+$/, '');
}

async function head(url) {
  try {
    const { stdout } = await run('curl', ['-sIL', '--max-time', '20', '-A', UA, url], {
      maxBuffer: 1024 * 1024,
    });
    const codes = [...stdout.matchAll(/^HTTP\/[\d.]+ (\d{3})/gm)].map((m) => Number(m[1]));
    const xfo = (stdout.match(/^x-frame-options:.*$/gim) ?? []).join(' ').toLowerCase();
    const csp = (stdout.match(/^content-security-policy:.*$/gim) ?? []).join(' ').toLowerCase();
    const location = (stdout.match(/^location:.*$/gim) ?? []).pop() ?? '';
    const ok = codes.some((c) => c >= 200 && c < 400);
    const denied = /sameorigin|deny/.test(xfo) || (csp.includes('frame-ancestors') && !csp.includes('frame-ancestors *'));
    return { ok, denied, codes, location };
  } catch {
    return { ok: false, denied: true, codes: [], location: '' };
  }
}

async function main() {
  const candidates = JSON.parse(fs.readFileSync(path.join(OUT, `candidates${suffix}.json`), 'utf8'));
  const rejects = [];
  const shortlist = [];

  for (const raw of candidates) {
    const item = { ...raw, licence: normaliseLicence(raw.licence) };
    if (!LICENCES.has(item.licence)) {
      rejects.push({ ...item, reason: item.licence ? `licence ${item.licence}` : 'no licence file' });
      continue;
    }
    const url = clean(item.homepage ?? '');
    if (!url) {
      rejects.push({ ...item, reason: 'no web build' });
      continue;
    }
    if (!url.startsWith('https://')) {
      rejects.push({ ...item, reason: 'not https' });
      continue;
    }
    if (REPO_HOSTS.test(url)) {
      rejects.push({ ...item, reason: 'links to a repo, not a build' });
      continue;
    }
    shortlist.push({ ...item, playUrl: url });
  }

  console.error(`shortlist: ${shortlist.length}, rejects so far: ${rejects.length}`);

  const verified = [];
  const queue = shortlist.slice(0, Number.isFinite(limit) ? limit : shortlist.length);
  let cursor = 0;

  async function worker() {
    while (cursor < queue.length) {
      const item = queue[cursor];
      cursor += 1;
      const h = await head(item.playUrl);
      if (!h.ok) {
        rejects.push({ ...item, reason: `play url ${h.codes.join('/') || 'no answer'}` });
        continue;
      }
      verified.push({ ...item, embed: !h.denied, status: h.codes[h.codes.length - 1] ?? 0 });
    }
  }

  await Promise.all(Array.from({ length: 12 }, worker));

  fs.writeFileSync(path.join(OUT, `verified${suffix}.json`), `${JSON.stringify(verified, null, 1)}\n`);
  fs.writeFileSync(path.join(OUT, `rejects${suffix}.json`), `${JSON.stringify(rejects, null, 1)}\n`);
  console.log(`verified: ${verified.length}`);
  console.log(`rejected: ${rejects.length}`);
}

main();
