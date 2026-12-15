// rescue.mjs — second picture path for designed tiles the main capture pass
// keeps refusing. Every method keeps the same bar as the main capture: the
// picture must show the game, not a menu, not a logo, not a loading screen.
//
// Usage:
//   node tools/ingest/rescue.mjs --method=wait          [--slice=0/2] [--site=js13k] [--minutes=35]
//   node tools/ingest/rescue.mjs --method=click-centre
//   node tools/ingest/rescue.mjs --method=click-play
//   node tools/ingest/rescue.mjs --method=raw
//   node tools/ingest/rescue.mjs --method=gallery
//   node tools/ingest/rescue.mjs merge                   # apply keeps, write rescue-progress.json
//
// The methods, one per site where one method keeps failing:
//   wait          Open the game's own direct play URL, wait longer and do not
//                 click. Frames at 8, 12, 16 and 20 s; a page that draws its
//                 frame after 8 to 20 s is caught. If the page screenshot is
//                 blank but the largest canvas holds a drawn frame (headless
//                 WebGL), the canvas image is used for the same checks.
//   click-centre  One click in the middle of the canvas/frame, then frames at
//                 3, 8 and 15 s; keep the best frame by the existing frame
//                 score. The middle must change after the click.
//   click-play    The same single click at the usual Play button position (a
//                 visible Play/Start control if there is one, else lower
//                 centre), frames at 3, 8 and 15 s.
//   raw           For GitHub-hosted games: open the raw page path
//                 (index.html) directly, or the Pages index / a raw render of
//                 index.html when the play URL is a repo URL. Same wait checks.
//   gallery       For itch.io cards whose live capture keeps failing: read the
//                 game page's own screenshot gallery, take the first image
//                 that passes the play-field checks (not a logo, banner, menu
//                 or loading screen), downscale it to the card size (880x495)
//                 and mark it as a page image, not a live capture.
//
// Capture rules are kept: a page gets 40 s (page-only hang rule: close the
// page, keep the browser), a fresh browser after 20 pages, and a clean stop
// at the wall clock (35 minutes by default). Progress is saved per attempt.
// `merge` writes the combined progress to out/rescue-progress.json.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { metrics as frameMetrics, pick as pickFrame, centreDifference, FRAME_SHAPE, score as frameScore } from './frame-score.mjs';
import { modelScore } from './frame-model.mjs';
import { featuresOf } from './frame-features.mjs';

const OUT = 'tools/ingest/out';
const SHOTS = 'public/shots';
const SHOT_WIDTH = 880;
const SHOT_HEIGHT = 495;
const PAGE_CAP_MS = 40000;
const FRESH_AFTER = 20;
const FRAME_MIN_SCORE = Number(process.env.FRAME_MIN_SCORE ?? 0.5);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const UA_INGEST = 'gamehub-ingest/1.6 (+https://github.com/opencodepers/gamehub)';

const arg = (name, fallback) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const flag = (name) => process.argv.includes(`--${name}`);
const step = (process.argv[2] ?? '').toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const START_TEXT = /^(start|start game|new game|new|play|play now|click to play|tap to start|tap to play|press start|begin|enter|continue|play!)$/i;

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};

function freshState() {
  const games = readJson('data/games.json', []);
  const screens = readJson('data/screens.json', []);
  const meta = readJson('data/meta.json', {});
  const gameBySlug = new Map(games.map((g) => [g.slug, g]));
  const screenBySlug = new Map(screens.map((s) => [s.slug, s]));
  return { games, screens, meta, gameBySlug, screenBySlug };
}

function siteOf(url) {
  try {
    const host = new URL(url).hostname;
    if (host === 'play.js13kgames.com') return 'js13k';
    if (/itch\.io$/.test(host)) return 'itch';
    if (/github\.io$/.test(host)) return 'ghpages';
    if (host === 'github.com' || host === 'www.github.com') return 'github';
    if (/archive\.org$/.test(host)) return 'archive';
    return 'other';
  } catch {
    return 'other';
  }
}

function designedSlugs() {
  const { gameBySlug, screenBySlug } = freshState();
  const out = [];
  for (const [slug, screen] of screenBySlug) {
    if (screen.status !== 'placeholder' && screen.status !== 'menu') continue;
    const game = gameBySlug.get(slug);
    if (!game) continue;
    out.push({ slug, game, screen });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Progress: one file per process, merged by `merge`.
// ---------------------------------------------------------------------------
const scratchDir = '.scratch';
function progressFile() {
  const slice = arg('slice', 'main').replace('/', '-');
  const method = arg('method', 'all');
  return path.join(scratchDir, `rescue-progress-${method}-${slice}.json`);
}
function loadAttempts() {
  const attempts = {};
  try {
    for (const name of fs.readdirSync(scratchDir)) {
      if (!/^rescue-progress-.*\.json$/.test(name)) continue;
      const data = readJson(path.join(scratchDir, name), {});
      for (const [slug, row] of Object.entries(data.slugs ?? {})) {
        if (!attempts[slug]) attempts[slug] = { slug, attempts: {}, hangs: {} };
        for (const [method, entry] of Object.entries(row.attempts ?? {})) {
          const old = attempts[slug].attempts[method];
          if (!old || String(entry.at) > String(old.at)) attempts[slug].attempts[method] = entry;
        }
        for (const [method, count] of Object.entries(row.hangs ?? {})) {
          attempts[slug].hangs[method] = Math.max(attempts[slug].hangs[method] ?? 0, count);
        }
      }
    }
  } catch {
    /* no scratch yet */
  }
  try {
    const merged = readJson(path.join(OUT, 'rescue-progress.json'), {});
    for (const [slug, row] of Object.entries(merged.slugs ?? {})) {
      if (!attempts[slug]) attempts[slug] = { slug, attempts: {}, hangs: {} };
      for (const [method, entry] of Object.entries(row.attempts ?? {})) {
        const old = attempts[slug].attempts[method];
        if (!old || String(entry.at) > String(old.at)) attempts[slug].attempts[method] = entry;
      }
    }
  } catch {
    /* no merged file yet */
  }
  return attempts;
}
function loadLiveFailure() {
  // Slugs whose live capture already failed: the main cache, the capture
  // progress file, or a rescue live method.
  const failed = new Set();
  const cache = readJson(path.join(OUT, 'bulk-cache.json'), { repos: {} });
  const slugOf = (row) =>
    row.capture?.slug ??
    (row.repo.startsWith('upgrade:') || row.repo.startsWith('upgrade2:')
      ? row.repo.split(':')[1]
      : clean(row.name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48)
          .replace(/-$/, ''));
  for (const row of Object.values(cache.repos ?? {})) {
    if (row.gate?.status !== 'pass') continue;
    if (row.capture?.status === 'reject') failed.add(slugOf(row));
  }
  const cap = readJson(path.join(OUT, 'capture-progress.json'), { rows: {} });
  for (const row of Object.values(cap.rows ?? {})) {
    if (row.status === 'reject' && row.slug) failed.add(row.slug);
  }
  for (const [slug, row] of Object.entries(loadAttempts())) {
    for (const method of ['wait', 'click-centre', 'click-play', 'raw']) {
      if (row.attempts?.[method]?.status === 'reject') failed.add(slug);
    }
  }
  return failed;
}

const hashOf = (text) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

// ---------------------------------------------------------------------------
// Keep: write the WebP and mark the screen row.
// ---------------------------------------------------------------------------
function markKeep(record) {
  // Read the screen file fresh: the main capture may have upgraded the card
  // while this method was working. Never overwrite a real picture.
  const { screens, gameBySlug, screenBySlug } = freshState();
  const hit = screenBySlug.get(record.slug);
  if (!hit || (hit.status !== 'placeholder' && hit.status !== 'menu')) {
    return false;
  }
  const genre = (gameBySlug.get(record.slug)?.genre ?? 'game').toLowerCase();
  hit.status = 'recaptured';
  if (record.method === 'gallery') {
    hit.reason = `page image, itch page gallery, ${genre}`;
    hit.source = 'itch-page-screenshot';
  } else {
    hit.reason = `photo pass, ${genre} (${record.label})`;
    hit.source = `rescue-${record.method}`;
  }
  fs.writeFileSync('data/screens.json', `${JSON.stringify(screens, null, 2)}\n`);
  const upgradedFile = path.join(OUT, 'upgraded.json');
  const all = readJson(upgradedFile, []);
  if (!all.some((item) => item.slug === record.slug)) {
    all.push({ slug: record.slug, at: record.at, score: record.score, why: record.label });
  }
  fs.writeFileSync(upgradedFile, `${JSON.stringify(all, null, 1)}\n`);
  return true;
}

// ---------------------------------------------------------------------------
// Browser helpers shared with the main capture rules.
// ---------------------------------------------------------------------------
async function startControls(page, box) {
  const empty = { controls: [], overlay: false };
  const read = async (target) => {
    try {
      return await target.evaluate(
        ({ source, box }) => {
          const re = new RegExp(source, 'i');
          const shown = (el) => {
            const r = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return r.width > 8 && r.height > 8 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.1 && r.bottom > 0 && r.top < innerHeight;
          };
          const controls = [];
          for (const el of document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')) {
            const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
            if (!label || label.length > 40) continue;
            if (!re.test(label)) continue;
            if (!shown(el)) continue;
            controls.push(label);
          }
          let overlay = false;
          for (const el of document.querySelectorAll('div, section, dialog, [role="dialog"]')) {
            const style = getComputedStyle(el);
            if (style.position !== 'fixed' && style.position !== 'absolute' && el.tagName !== 'DIALOG') continue;
            if (!shown(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.width * r.height < box.width * box.height * 0.6) continue;
            if (!(el.innerText || '').trim()) continue;
            const background = style.backgroundColor || '';
            if (!background || background === 'rgba(0, 0, 0, 0)' || background === 'transparent') continue;
            if (Number(style.opacity) <= 0.5) continue;
            overlay = true;
            break;
          }
          return { controls: [...new Set(controls)].slice(0, 6), overlay };
        },
        { source: START_TEXT.source, box },
      );
    } catch {
      return empty;
    }
  };
  const seen = { controls: [], overlay: false };
  for (const frame of page.frames()) {
    const result = await read(frame);
    seen.controls.push(...result.controls);
    seen.overlay = seen.overlay || result.overlay;
  }
  return { controls: [...new Set(seen.controls)].slice(0, 6), overlay: seen.overlay };
}

async function biggestCanvas(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('canvas')]
      .map((canvas) => {
        const rect = canvas.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      })
      .filter((box) => box.width >= 320 && box.height >= 240 && box.y < 900);
    boxes.sort((a, b) => b.width * b.height - a.width * a.height);
    return boxes[0] ?? null;
  });
}
async function biggestFrame(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('iframe')]
      .map((frame) => {
        const rect = frame.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      })
      .filter((box) => box.width >= 320 && box.height >= 240 && box.y < 900);
    boxes.sort((a, b) => b.width * b.height - a.width * a.height);
    return boxes[0] ?? null;
  });
}
async function clip(page, box) {
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const x = Math.max(0, Math.min(box.x, viewport.width - 100));
  const y = Math.max(0, Math.min(box.y, viewport.height - 100));
  return page.screenshot({
    type: 'png',
    timeout: 12000,
    clip: {
      x,
      y,
      width: Math.max(320, Math.min(box.width, viewport.width - x)),
      height: Math.max(240, Math.min(box.height, viewport.height - y)),
    },
  });
}

async function shrink(png) {
  const { data } = await sharp(png)
    .resize(FRAME_SHAPE.W, FRAME_SHAPE.H, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}
const isBlank = (m) => m.centreMean < 8 || m.centreMean > 248 || m.colours < 3 || m.flatShare > 0.98;

/** One frame: page screenshot, or the largest canvas image when the
 * screenshot is blank but the canvas drew (headless WebGL compositing). */
async function grabFrame(page, box, prevRaw, firstRaw, at) {
  let png = await page.screenshot({ type: 'png', timeout: 12000 });
  let raw = await shrink(png);
  let metrics = frameMetrics(raw, prevRaw, firstRaw);
  let from = 'page';
  if (isBlank(metrics)) {
    try {
      const dataUrl = await page.evaluate(() => {
        const canvases = [...document.querySelectorAll('canvas')]
          .map((c) => ({ c, r: c.getBoundingClientRect() }))
          .filter(({ r }) => r.width >= 320 && r.height >= 240)
          .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
        if (!canvases.length) return null;
        try {
          return canvases[0].c.toDataURL('image/png');
        } catch {
          return null;
        }
      });
      if (dataUrl && dataUrl.startsWith('data:image')) {
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        const raw2 = await shrink(buf);
        const m2 = frameMetrics(raw2, prevRaw, firstRaw);
        if (!isBlank(m2) && frameScore(m2) > frameScore(metrics)) {
          png = buf;
          raw = raw2;
          metrics = m2;
          from = 'canvas';
        }
      }
    } catch {
      /* keep the page screenshot */
    }
  }
  return { at, png, raw, metrics, from };
}

function saveWebp(png, slug) {
  fs.mkdirSync(SHOTS, { recursive: true });
  return sharp(png)
    .resize(SHOT_WIDTH, SHOT_HEIGHT, { fit: 'cover', position: 'centre' })
    .webp({ quality: 84 })
    .toBuffer()
    .then((webp) => {
      const file = path.join(SHOTS, `${slug}.webp`);
      const tmp = path.join(SHOTS, `.${slug}.webp.tmp`);
      fs.writeFileSync(tmp, webp);
      fs.renameSync(tmp, file);
      return file;
    });
}

const frameBrief = (frames) =>
  frames.map((frame) => ({
    at: frame.at,
    score: frame.score,
    colours: frame.metrics.colours,
    motion: Number(frame.metrics.motion.toFixed(4)),
    centreMean: Number(frame.metrics.centreMean.toFixed(0)),
    flatShare: Number(frame.metrics.flatShare.toFixed(3)),
    startUi: frame.metrics.startUi ?? null,
    from: frame.from,
    why: frame.why,
  }));

/** The same four checks the main capture applies before it keeps a picture. */
function judgeFrames(frames) {
  const best = pickFrame(frames);
  const brief = frameBrief(frames);
  if (best.metrics.centreMean < 8 || best.metrics.centreMean > 248) {
    return { keep: false, why: 'every frame is blank', frames: brief };
  }
  const late = frames.filter((frame) => frame.at >= 12000);
  if (late.length >= 2 && late.every((frame) => frame.metrics.startUi === true)) {
    return { keep: false, why: 'a start control was still on screen at the end', frames: brief };
  }
  if (best.metrics.motion < 0.0025) {
    return { keep: false, why: 'the picture never moved (title or menu only)', frames: brief };
  }
  if (best.score < FRAME_MIN_SCORE) {
    return { keep: false, why: `no frame worth keeping (best ${best.score})`, frames: brief };
  }
  return { keep: true, best, frames: brief };
}

async function sampleWait(page) {
  const t0 = Date.now();
  const frames = [];
  let prev = null;
  let first = null;
  for (const at of [8000, 12000, 16000, 20000]) {
    const wait = at - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const frame = await grabFrame(page, null, prev, first, at);
    if (at >= 16000) {
      const box = (await biggestCanvas(page)) ?? (await biggestFrame(page)) ?? { x: 0, y: 0, width: 1280, height: 800 };
      const ui = await startControls(page, box);
      frame.metrics.startUi = ui.controls.length > 0 || ui.overlay;
      frame.controls = ui.controls;
      frame.overlay = ui.overlay;
    }
    frames.push(frame);
    if (!first) first = frame.raw;
    prev = frame.raw;
  }
  return frames;
}

async function runWaitOnUrl(page, url, slug, method, label) {
  await page.goto(url, { waitUntil: 'commit', timeout: 9000 });
  const frames = await sampleWait(page);
  const verdict = judgeFrames(frames);
  if (!verdict.keep) return { status: 'reject', why: verdict.why, frames: verdict.frames };
  const best = verdict.best;
  const box = (await biggestCanvas(page)) ?? (await biggestFrame(page)) ?? { x: 0, y: 0, width: 1280, height: 800 };
  let shot;
  if (best.from === 'page' && box.width >= 480 && box.height >= 320) {
    try {
      shot = await clip(page, box);
    } catch {
      shot = best.png;
    }
  } else shot = best.png;
  await saveWebp(shot, slug);
  return { status: 'keep', why: `best of ${frames.length} frames at ${best.at}ms (score ${best.score})`, score: best.score, source: best.from, frames: verdict.frames };
}

async function runClickOnUrl(page, url, slug, variant) {
  await page.goto(url, { waitUntil: 'commit', timeout: 9000 });
  await page.waitForTimeout(2400);
  let box = (await biggestCanvas(page)) ?? (await biggestFrame(page));
  if (!box) {
    await page.waitForTimeout(2600);
    box = (await biggestCanvas(page)) ?? (await biggestFrame(page));
  }
  if (!box) return { status: 'reject', why: 'no canvas on the page' };
  const basePng = await page.screenshot({ type: 'png', timeout: 12000 });
  const baseRaw = await shrink(basePng);
  let px = box.x + box.width / 2;
  let py = box.y + box.height / 2;
  if (variant === 'play') {
    const btn = await page
      .evaluate(() => {
        const re = /^(play|start|start game|play now|new game|begin|continue|enter|click to play|tap to start|tap to play)/i;
        const els = [...document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')];
        for (const el of els) {
          const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
          if (!label || label.length > 40 || !re.test(label)) continue;
          const r = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          if (r.width > 8 && r.height > 8 && st.visibility !== 'hidden' && st.display !== 'none' && r.bottom > 0 && r.top < innerHeight) {
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          }
        }
        return null;
      })
      .catch(() => null);
    if (btn) {
      px = btn.x;
      py = btn.y;
    } else {
      py = box.y + box.height * 0.62;
    }
  }
  const clickBox = box;
  const startUrl = page.url();
  await page.mouse.click(px, py).catch(() => {});
  const tc = Date.now();
  const frames = [];
  let prev = baseRaw;
  let first = baseRaw;
  for (const at of [3000, 8000, 15000]) {
    const wait = at - (Date.now() - tc);
    if (wait > 0) await page.waitForTimeout(wait);
    if (page.url() !== startUrl) return { status: 'reject', why: 'a click left the game page' };
    const frame = await grabFrame(page, clickBox, prev, first, at);
    if (at >= 8000) {
      const ui = await startControls(page, clickBox);
      frame.metrics.startUi = ui.controls.length > 0 || ui.overlay;
      frame.controls = ui.controls;
      frame.overlay = ui.overlay;
    }
    frames.push(frame);
    prev = frame.raw;
  }
  const clickDiff = centreDifference(baseRaw, frames[0].raw);
  if (clickDiff < 0.002) {
    return { status: 'reject', why: 'the middle did not change after a click', clickDiff: Number(clickDiff.toFixed(4)), frames: [] };
  }
  const verdict = judgeFrames(frames);
  if (!verdict.keep) return { status: 'reject', why: verdict.why, clickDiff: Number(clickDiff.toFixed(4)), frames: verdict.frames };
  const best = verdict.best;
  let shot;
  if (best.from === 'page' && clickBox.width >= 480 && clickBox.height >= 320) {
    try {
      shot = await clip(page, clickBox);
    } catch {
      shot = best.png;
    }
  } else shot = best.png;
  await saveWebp(shot, slug);
  return { status: 'keep', why: `best of ${frames.length} frames at ${best.at}ms (score ${best.score})`, score: best.score, source: best.from, clickDiff: Number(clickDiff.toFixed(4)), frames: verdict.frames };
}

// ---------------------------------------------------------------------------
// Raw GitHub path candidates.
// ---------------------------------------------------------------------------
function rawCandidates(playUrl) {
  const out = [];
  try {
    const u = new URL(playUrl);
    if (u.hostname.endsWith('.github.io')) {
      const owner = u.hostname.split('.')[0];
      const seg = u.pathname.split('/').filter(Boolean);
      const repo = seg[0] || `${owner}.github.io`;
      const rel = seg.slice(1).join('/');
      const dir = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
      if (!/\.[a-z0-9]+$/i.test(u.pathname)) {
        out.push(`${u.origin}${dir}index.html`);
        if (!u.pathname.endsWith('/')) out.push(`${u.origin}${dir}`);
      }
      const relIsFile = /\.[a-z0-9]+$/i.test(rel);
      const primary = rel ? (relIsFile ? rel : `${rel}/index.html`) : 'index.html';
      const paths = [...new Set([primary, 'index.html'])];
      for (const branch of ['HEAD', 'main', 'master']) {
        for (const p of paths) {
          out.push(`https://raw.githack.com/${owner}/${repo}/${branch}/${p}`);
        }
      }
    } else if (u.hostname === 'github.com' || u.hostname === 'www.github.com') {
      const [owner, repo] = u.pathname.split('/').filter(Boolean);
      if (owner && repo) {
        out.push(`https://${owner}.github.io/${repo}/index.html`);
        out.push(`https://${owner}.github.io/${repo}/`);
        for (const branch of ['HEAD', 'main', 'master']) {
          out.push(`https://raw.githack.com/${owner}/${repo}/${branch}/index.html`);
        }
      }
    }
  } catch {
    /* bad URL: no raw candidates */
  }
  return [...new Set(out)].filter((url) => url !== playUrl).slice(0, 5);
}

// ---------------------------------------------------------------------------
// itch.io page screenshot gallery (only where live capture keeps failing).
// ---------------------------------------------------------------------------
async function fetchText(url, tries = 2) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(25000),
        redirect: 'follow',
      });
      if (res.status === 429 || res.status === 503) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (!res.ok) return { ok: false, status: res.status, html: '' };
      const html = await res.text();
      // A tiny page or a challenge page is pitchfork-style throttling, not the
      // game page: wait and ask again.
      if (html.length < 1500 || /just a moment|enable javascript|captcha/i.test(html.slice(0, 600))) {
        if (attempt < tries - 1) {
          await sleep(3500 * (attempt + 1));
          continue;
        }
        return { ok: false, status: 0, html: '' };
      }
      return { ok: true, status: res.status, html };
    } catch {
      await sleep(2000 * (attempt + 1));
    }
  }
  return { ok: false, status: 0, html: '' };
}

function galleryUrls(html) {
  const start = html.indexOf('class="screenshot_list"');
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = rest.indexOf('</div>');
  const list = rest.slice(0, end > 0 ? end : 8000);
  const urls = [...list.matchAll(/<a[^>]+href="(https:\/\/img\.itch\.zone\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  const see = new Set();
  const out = [];
  for (const url of urls) {
    if (see.has(url)) continue;
    see.add(url);
    out.push(url);
  }
  return out.slice(0, 8);
}

/** Is this gallery image a play-field picture and not a logo, banner, menu
 * or loading screen? Same frame reasons, made strict for a still image. */
function galleryImagePass(meta, m, relaxed = false) {
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  const minW = relaxed ? 320 : 400;
  const minH = relaxed ? 200 : 240;
  const minAspect = relaxed ? 1.0 : 1.15;
  const maxAspect = relaxed ? 3.2 : 2.8;
  const minColours = relaxed ? 14 : 24;
  const maxFlat = relaxed ? 0.62 : 0.5;
  const minCentre = relaxed ? 13 : 18;
  if (width < minW || height < minH) return 'too small';
  const aspect = width / height;
  if (aspect < minAspect || aspect > maxAspect) return 'wrong shape';
  if (m.centreMean < 8 || m.centreMean > 248) return 'blank image';
  if (m.colours < minColours) return `few colours (${m.colours})`;
  if (m.flatShare > maxFlat) return `mostly flat (${Math.round(m.flatShare * 100)}%)`;
  if (m.centre < minCentre) return 'plain centre';
  if (m.outerFlat > 0.92 && m.centre > 40) return 'logo on a flat border';
  if (m.colours < 20 && m.flatShare > 0.45 && m.topBand > 0.2 && m.centre < 30) return 'small text on a plain background';
  return '';
}

function gallerySkip() {
  return readJson(path.join(scratchDir, 'rescue-gallery-skip.json'), {});
}

async function runGallery(game, slug) {
  const relaxed = flag('relaxed');
  const page = await fetchText(game.playUrl, 2);
  if (!page.ok) return { status: 'reject', why: page.status ? `itch page http ${page.status}` : 'itch page did not answer' };
  const skipped = new Set(gallerySkip()[slug] ?? []);
  const urls = galleryUrls(page.html).filter((url) => !skipped.has(url));
  if (!urls.length) return { status: 'reject', why: 'no screenshot gallery on the page' };
  const tries = [];
  for (let i = 0; i < urls.length; i += 1) {
    let buf;
    try {
      const res = await fetch(urls[i], { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
      if (!res.ok) {
        tries.push(`#${i + 1} http ${res.status}`);
        continue;
      }
      buf = Buffer.from(await res.arrayBuffer());
    } catch {
      tries.push(`#${i + 1} download failed`);
      continue;
    }
    let meta;
    let m;
    try {
      meta = await sharp(buf).metadata();
      const raw = await shrink(buf);
      m = frameMetrics(raw, null, null);
    } catch {
      tries.push(`#${i + 1} not an image`);
      continue;
    }
    const bad = galleryImagePass(meta, m, relaxed);
    if (bad) {
      tries.push(`#${i + 1} ${bad}`);
      continue;
    }
    let ms = null;
    try {
      ms = modelScore(await featuresOf(buf));
    } catch {
      ms = null;
    }
    await saveWebp(buf, slug);
    return {
      status: 'keep',
      why: `gallery image ${i + 1} of ${urls.length} (${meta.width}x${meta.height}, ${m.colours} colours)`,
      score: frameScore(m),
      source: 'page-image',
      imageUrl: urls[i],
      modelScore: ms,
      frames: [{ at: 0, score: frameScore(m), colours: m.colours, motion: 0, centreMean: Number(m.centreMean.toFixed(0)), flatShare: Number(m.flatShare.toFixed(3)), why: ['page screenshot'] }],
      tried: tries,
    };
  }
  return { status: 'reject', why: `no gallery image passed the play-field check (${urls.length} tried)`, tried: tries.slice(0, 8) };
}

// ---------------------------------------------------------------------------
// Browser driver: page cap, page-only hang rule, fresh browser after 20
// pages, clean stop at the wall clock.
// ---------------------------------------------------------------------------
async function runBrowser(method, targets) {
  const { chromium } = await import('playwright');
  const minutes = Number(arg('minutes', '35'));
  const deadline = minutes ? Date.now() + minutes * 60000 : 0;
  const workers = Math.max(1, Math.min(2, Number(arg('workers', '2'))));
  const limit = Number(arg('limit', '0'));
  const LAUNCH = {
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
    timeout: 25000,
  };
  const attempts = loadAttempts();
  const progress = { slugs: {}, updated: null };
  const file = progressFile();
  const prior = readJson(file, {});
  if (prior.slugs) progress.slugs = prior.slugs;
  const saveProgress = () => {
    progress.updated = new Date().toISOString();
    fs.writeFileSync(file, `${JSON.stringify(progress, null, 1)}\n`);
  };
  const remember = (slug, methodName, result, extra = {}) => {
    const at = new Date().toISOString();
    if (!progress.slugs[slug]) progress.slugs[slug] = { slug, attempts: {}, hangs: {} };
    if (!attempts[slug]) attempts[slug] = { slug, attempts: {}, hangs: {} };
    if (!attempts[slug].attempts) attempts[slug].attempts = {};
    if (!attempts[slug].hangs) attempts[slug].hangs = {};
    const entry = {
      status: result.status,
      why: result.why,
      at,
      score: result.score ?? null,
      source: result.source ?? null,
      imageUrl: result.imageUrl ?? null,
      clickDiff: result.clickDiff ?? null,
      frames: result.frames ?? null,
      tried: result.tried ?? null,
      ...extra,
    };
    progress.slugs[slug].attempts[methodName] = entry;
    attempts[slug].attempts[methodName] = entry;
    if (result.status === 'keep') {
      const cur = freshState().screenBySlug.get(slug);
      entry.orig = cur ? { status: cur.status, reason: cur.reason } : null;
      const ok = markKeep({ slug, at, score: result.score ?? 0, method: methodName, label: labelOf(methodName) });
      entry.marked = ok;
    }
    saveProgress();
  };
  const labelOf = (m) => ({
    wait: 'long wait, no click',
    'click-centre': 'one click, centre',
    'click-play': 'one click, play position',
    raw: 'raw index.html page',
    gallery: 'itch page screenshot',
  }[m] ?? m);

  const queue = [...targets];
  let done = 0;
  let kept = 0;
  let stopped = false;
  const reasons = new Map();
  let restarts = 0;

  await Promise.all(
    Array.from({ length: workers }, async () => {
      const startBrowser = async () => {
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          try {
            return await chromium.launch(LAUNCH);
          } catch {
            await sleep(2000);
          }
        }
        return null;
      };
      let browser = await startBrowser();
      let pagesOnBrowser = 0;
      let hangStreak = 0;
      while (queue.length && !stopped) {
        if (deadline && Date.now() > deadline) {
          stopped = true;
          console.log(`rescue ${method}: wall clock reached after ${done} pages, ${kept} kept`);
          break;
        }
        if (limit && done >= limit) {
          stopped = true;
          break;
        }
        const job = queue.shift();
        if (!browser) {
          browser = await startBrowser();
          if (!browser) {
            queue.unshift(job);
            await sleep(4000);
            continue;
          }
        }
        let page;
        let capped = false;
        let watchdog;
        try {
          page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
          page.setDefaultTimeout(4000);
          watchdog = setTimeout(() => {
            capped = true;
            void page?.close().catch(() => {});
          }, PAGE_CAP_MS);
          const { slug, game } = job;
          const directUrl = job.playUrl ?? game.playUrl;
          let result;
          if (method === 'wait') {
            result = await runWaitOnUrl(page, directUrl, slug, method, labelOf(method));
          } else if (method === 'click-centre' || method === 'click-play') {
            result = await runClickOnUrl(page, directUrl, slug, method === 'click-play' ? 'play' : 'centre');
          } else if (method === 'raw') {
            const cands = rawCandidates(game.playUrl);
            result = { status: 'reject', why: 'no raw GitHub index path for this URL' };
            for (const cand of cands) {
              if (capped) break;
              const one = await runWaitOnUrl(page, cand, slug, method, labelOf(method));
              if (one.status === 'keep') {
                one.why = `${cand} — ${one.why}`;
                result = one;
                break;
              }
              result = one;
              result.tried = [...(result.tried ?? []), { url: cand, why: one.why }];
            }
            if (result.frames) result.frames = result.frames.slice(0, 8);
          } else {
            result = { status: 'reject', why: 'unknown method' };
          }
          if (capped) throw Object.assign(new Error('page cap'), { capped: true });
          remember(slug, method, result, { site: siteOf(game.playUrl) });
          reasons.set(result.why.replace(/\(.*$/, '').trim().slice(0, 60), (reasons.get(result.why.replace(/\(.*$/, '').trim().slice(0, 60)) ?? 0) + 1);
          if (result.status === 'keep') {
            kept += 1;
            console.log(`KEEP ${method} ${slug} — ${result.why}`);
          } else {
            console.log(`miss ${method} ${slug} — ${String(result.why).slice(0, 80)}`);
          }
        } catch (error) {
          const message = String(error?.message ?? error);
          if (capped || error?.capped) {
            hangStreak += 1;
            console.log(`rescue ${method}: page cap ${PAGE_CAP_MS / 1000}s reached (hang ${hangStreak} in a row) at ${new Date().toISOString()}`);
            let closed = !page;
            if (page) {
              closed = await Promise.race([page.close().then(() => true).catch(() => false), sleep(6000).then(() => false)]);
            }
            if (!closed) {
              await Promise.race([browser?.close().catch(() => {}), sleep(8000)]);
              browser = await startBrowser();
              restarts += 1;
            }
            // The page-only hang rule: the hung page closes and the browser is
            // kept. A row hangs at most twice, exactly like the main capture.
            const slug = job.slug;
            if (!attempts[slug]) attempts[slug] = { slug, attempts: {}, hangs: {} };
            if (!attempts[slug].hangs) attempts[slug].hangs = {};
            const count = (attempts[slug].hangs[method] ?? 0) + 1;
            attempts[slug].hangs[method] = count;
            progress.slugs[slug] = { slug, attempts: progress.slugs[slug]?.attempts ?? {}, hangs: { ...(progress.slugs[slug]?.hangs ?? {}), [method]: count } };
            saveProgress();
            if (count <= 2) queue.push(job);
            else remember(slug, method, { status: 'reject', why: 'page hung twice' }, { site: siteOf(job.game.playUrl) });
          } else {
            remember(job.slug, method, { status: 'reject', why: `page error ${message.slice(0, 60)}` }, { site: siteOf(job.game.playUrl) });
          }
        } finally {
          clearTimeout(watchdog);
          if (!capped) hangStreak = 0;
          done += 1;
          if (page) await Promise.race([page.close().catch(() => {}), sleep(6000)]);
          pagesOnBrowser += 1;
          if (pagesOnBrowser >= FRESH_AFTER && queue.length && !stopped) {
            await Promise.race([browser?.close().catch(() => {}), sleep(8000)]);
            browser = await startBrowser();
            pagesOnBrowser = 0;
            console.log(`rescue ${method}: fresh browser after ${FRESH_AFTER} pages at ${new Date().toISOString()}`);
          }
          if (done % 10 === 0) console.log(`rescue ${method} ${done}/${targets.length}, kept ${kept}`);
        }
      }
      await Promise.race([browser?.close().catch(() => {}), sleep(8000)]);
    }),
  );
  saveProgress();
  console.log(`rescue ${method}: ${done} attempts, ${kept} kept, ${restarts} browser restarts`);
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${count}  ${why}`);
}

async function runGalleryPass(targets) {
  const minutes = Number(arg('minutes', '35'));
  const deadline = minutes ? Date.now() + minutes * 60000 : 0;
  const attempts = loadAttempts();
  const progress = { slugs: {}, updated: null };
  const file = progressFile();
  const prior = readJson(file, {});
  if (prior.slugs) progress.slugs = prior.slugs;
  const saveProgress = () => {
    progress.updated = new Date().toISOString();
    fs.writeFileSync(file, `${JSON.stringify(progress, null, 1)}\n`);
  };
  let done = 0;
  let kept = 0;
  let stopped = false;
  const reasons = new Map();
  let i = 0;
  while (i < targets.length && !stopped) {
    if (deadline && Date.now() > deadline) {
      stopped = true;
      console.log(`rescue gallery: wall clock reached after ${done} pages, ${kept} kept`);
      break;
    }
    const batch = targets.slice(i, i + 2);
    i += batch.length;
    await Promise.all(
      batch.map(async ({ slug, game }) => {
        if (deadline && Date.now() > deadline) return;
        const result = await runGallery(game, slug);
        const at = new Date().toISOString();
        if (!progress.slugs[slug]) progress.slugs[slug] = { slug, attempts: {}, hangs: {} };
        if (!attempts[slug]) attempts[slug] = { slug, attempts: {}, hangs: {} };
        const prevGallery = attempts[slug].attempts?.gallery;
        const weakRetry = flag('retryWeak') && prevGallery && /no gallery image passed/i.test(String(prevGallery.why));
        const retries = result.status === 'reject' && prevGallery && !weakRetry ? (prevGallery.retries ?? 0) + 1 : 0;
        const weakRetries = result.status === 'reject' && weakRetry ? (prevGallery.weakRetries ?? 0) + 1 : prevGallery?.weakRetries ?? 0;
        const entry = { status: result.status, why: result.why, at, score: result.score ?? null, source: result.source ?? null, imageUrl: result.imageUrl ?? null, frames: result.frames ?? null, tried: result.tried ?? null, site: 'itch', ...(retries ? { retries } : {}), ...(weakRetries ? { weakRetries } : {}) };
        progress.slugs[slug].attempts.gallery = entry;
        attempts[slug].attempts.gallery = entry;
        if (result.status === 'keep') {
          const cur = freshState().screenBySlug.get(slug);
          entry.orig = cur ? { status: cur.status, reason: cur.reason } : null;
          entry.marked = markKeep({ slug, at, score: result.score ?? 0, method: 'gallery', label: 'itch page screenshot' });
          kept += 1;
          console.log(`KEEP gallery ${slug} — ${result.why}`);
        }
        saveProgress();
        done += 1;
        const k = result.why.replace(/\(.*$/, '').trim().slice(0, 60);
        reasons.set(k, (reasons.get(k) ?? 0) + 1);
        if (done % 10 === 0) console.log(`rescue gallery ${done}/${targets.length}, kept ${kept}`);
        await sleep(600);
      }),
    );
  }
  saveProgress();
  console.log(`rescue gallery: ${done} attempts, ${kept} kept`);
  for (const [why, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${count}  ${why}`);
}

// ---------------------------------------------------------------------------
// Selection and merge.
// ---------------------------------------------------------------------------
function loadEmbedUrls() {
  const map = new Map();
  const cache = readJson(path.join(OUT, 'bulk-cache.json'), { repos: {} });
  const slugOf = (row) =>
    row.capture?.slug ??
    (row.repo.startsWith('upgrade:') || row.repo.startsWith('upgrade2:')
      ? row.repo.split(':')[1]
      : clean(row.name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48)
          .replace(/-$/, ''));
  for (const row of Object.values(cache.repos ?? {})) {
    if (row.gate?.status === 'pass' && row.embedUrl) map.set(slugOf(row), row.embedUrl);
  }
  return map;
}

function selectTargets(method) {
  const slice = arg('slice', '');
  const siteArg = arg('site', '');
  const sites = siteArg ? new Set(siteArg.split(',')) : null;
  const attempts = loadAttempts();
  const liveFailed = loadLiveFailure();
  const embeds = method === 'raw' || method === 'gallery' ? new Map() : loadEmbedUrls();
  const liveMethod = method === 'wait' || method === 'click-centre' || method === 'click-play';
  const list = designedSlugs().filter(({ slug, game }) => {
    const row = attempts[slug];
    if (row) {
      if (Object.values(row.attempts ?? {}).some((a) => a.status === 'keep')) return false;
      const priorEntry = row.attempts?.[method];
      if (priorEntry) {
        // A throttled page or a timeout is not a verdict on the gallery: one
        // later pass may ask again when --retryNoGallery is set.
        const transient =
          method === 'gallery' &&
          ((flag('retryNoGallery') &&
            /no screenshot gallery|itch page http|did not answer|download failed/i.test(String(priorEntry.why)) &&
            (priorEntry.retries ?? 0) < 2) ||
            (flag('retryWeak') &&
              /no gallery image passed/i.test(String(priorEntry.why)) &&
              (priorEntry.weakRetries ?? 0) < 1));
        if (!transient) return false;
      }
    }
    const site = siteOf(game.playUrl);
    if (sites && !sites.has(site)) return false;
    if (method === 'gallery') {
      if (site !== 'itch') return false;
      if (!liveFailed.has(slug)) return false;
    }
    // For itch.io the live methods only need to run where no live failure is
    // on record yet: that failure is what lets the gallery method help.
    if (liveMethod && site === 'itch' && liveFailed.has(slug)) return false;
    if (method === 'raw') {
      if (site !== 'ghpages' && site !== 'github') return false;
      if (!rawCandidates(game.playUrl).length) return false;
    }
    if (slice) {
      const [idx, count] = slice.split('/').map(Number);
      if (Number.isInteger(idx) && Number.isInteger(count) && count > 0 && hashOf(slug) % count !== idx) return false;
    }
    return true;
  });
  const withUrl = list.map((target) => ({
    ...target,
    playUrl: siteOf(target.game.playUrl) === 'itch' ? embeds.get(target.slug) ?? target.game.playUrl : target.game.playUrl,
  }));
  if (method === 'gallery') return withUrl.sort((a, b) => (a.screen.status === 'menu' ? -1 : 0) - (b.screen.status === 'menu' ? -1 : 0) || a.slug.localeCompare(b.slug));
  if (method === 'raw') return withUrl.sort((a, b) => a.slug.localeCompare(b.slug));
  const order = { js13k: 0, ghpages: 1, other: 2, github: 1, itch: 3, archive: 4 };
  return withUrl.sort((a, b) => (order[siteOf(a.game.playUrl)] ?? 9) - (order[siteOf(b.game.playUrl)] ?? 9) || a.slug.localeCompare(b.slug));
}

function mergeProgress() {
  const attempts = loadAttempts();
  // Apply any keep that has not reached screens.json yet.
  let applied = 0;
  for (const [slug, row] of Object.entries(attempts)) {
    for (const [method, entry] of Object.entries(row.attempts ?? {})) {
      if (entry.status !== 'keep') continue;
      const shot = path.join(SHOTS, `${slug}.webp`);
      if (!fs.existsSync(shot)) continue;
      if (entry.marked === false) continue;
      const did = markKeep({ slug, at: entry.at, score: entry.score ?? 0, method, label: method === 'gallery' ? 'itch page screenshot' : { wait: 'long wait, no click', 'click-centre': 'one click, centre', 'click-play': 'one click, play position', raw: 'raw index.html page' }[method] ?? method });
      if (did) applied += 1;
    }
  }
  const merged = { updated: new Date().toISOString(), slugs: attempts };
  fs.writeFileSync(path.join(OUT, 'rescue-progress.json'), `${JSON.stringify(merged, null, 1)}\n`);
  const byMethod = {};
  for (const row of Object.values(attempts)) {
    for (const [method, entry] of Object.entries(row.attempts ?? {})) {
      if (!byMethod[method]) byMethod[method] = { attempts: 0, keeps: 0 };
      byMethod[method].attempts += 1;
      if (entry.status === 'keep') byMethod[method].keeps += 1;
    }
  }
  console.log(`merge: ${Object.keys(attempts).length} slugs, ${applied} keeps applied to screens.json`);
  for (const [method, stat] of Object.entries(byMethod)) console.log(`  ${method}: ${stat.keeps} kept of ${stat.attempts} attempts`);
  return byMethod;
}

// ---------------------------------------------------------------------------
// Main.
// ---------------------------------------------------------------------------
if (step === 'merge') {
  mergeProgress();
} else {
  const method = arg('method', '');
  if (!method) {
    console.error('rescue: pass --method=wait|click-centre|click-play|raw|gallery or use `merge`.');
    process.exit(1);
  }
  if (!['wait', 'click-centre', 'click-play', 'raw', 'gallery'].includes(method)) {
    console.error(`rescue: unknown method ${method}`);
    process.exit(1);
  }
  const targets = selectTargets(method);
  const limit = Number(arg('limit', '0'));
  const sliced = limit ? targets.slice(0, limit) : targets;
  console.log(`rescue ${method}: ${sliced.length} designed cards to try`);
  if (!sliced.length) process.exit(0);
  if (method === 'gallery') await runGalleryPass(sliced);
  else await runBrowser(method, sliced);
}
