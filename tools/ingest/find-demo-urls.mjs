// For the pages that never drew a frame, look for another live play link.
// Usage: node tools/ingest/find-demo-urls.mjs
//
// Reads the capture pass state, takes every game marked `no-frame`, and asks its
// README for a different host: a github.io page, a demo link or a play link.
// Writes tools/ingest/out/demo-urls.json with the ones that have a new URL and
// tools/ingest/out/no-demo.json with the rest.
import fs from 'node:fs';

const state = JSON.parse(fs.readFileSync('tools/ingest/out/capture-candidates.json', 'utf8'));
const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const byslug = new Map(games.map((g) => [g.slug, g]));
const noFrame = Object.entries(state).filter(([, v]) => v.status === 'no-frame').map(([slug]) => slug);

async function get(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const found = [];
const none = [];
for (const slug of noFrame) {
  const game = byslug.get(slug);
  if (!game) continue;
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(game.repo.replace(/\/$/, ''));
  let text = null;
  if (m) {
    for (const file of ['README.md', 'readme.md', 'README.rst']) {
      text = await get(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/${file}`);
      if (text) break;
    }
  }
  const links = text ? [...text.matchAll(/https?:\/\/[^\s)"'<>]+/g)].map((x) => x[0]) : [];
  const candidate = links.find((href) => /github\.io|\.itch\.io|vercel\.app|netlify\.app|pages\.dev/i.test(href) && !/badge|shields\.io|travis|github\.com/i.test(href));
  if (candidate) found.push({ slug, title: game.title, current: game.playUrl, demo: candidate.replace(/[.,)]$/, '') });
  else none.push({ slug, title: game.title, playUrl: game.playUrl, repo: game.repo });
}

fs.writeFileSync('tools/ingest/out/demo-urls.json', `${JSON.stringify(found, null, 1)}\n`);
fs.writeFileSync('tools/ingest/out/no-demo.json', `${JSON.stringify(none, null, 1)}\n`);
console.log('no-frame', noFrame.length, 'with a demo link', found.length, 'without', none.length);
