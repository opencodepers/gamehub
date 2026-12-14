# Ingest

The catalogue grows by machine: one script, four steps, one JSON cache. Each
step writes what the next reads, so a run can stop and pick up where it left
off.

## `bulk.mjs` — the pipeline

```bash
export github=<your GitHub token>                        # never printed, never written
node tools/ingest/bulk.mjs harvest --pages=3             # GitHub -> out/bulk-candidates.json
node tools/ingest/bulk.mjs gate --limit=6000             # licence, demo URL, is it a game
node tools/ingest/bulk.mjs capture --limit=1100          # browser: plays? picture? -> shots
node tools/ingest/bulk.mjs add --target=400              # -> data/*.json
node tools/ingest/bulk.mjs report                        # what the cache holds
node tools/ingest/bulk.mjs all --target=400               # all four, in order
```

| Step | What it does | Writes |
| --- | --- | --- |
| `harvest` | Asks the GitHub search API for repositories under 114 topics (`html5-game`, `canvas-game`, `phaser`, `pixi`, `kaboom`, `threejs`, `babylonjs`, `godot`, `love2d`, `gdevelop`, `construct`, …) and 79 keyword phrases, three pages of 100 each. It pages, waits for the search window when the rate limit is spent, and records repo, stars, last push, licence, homepage, topics and description. | `out/bulk-candidates.json`, the cache |
| `gate` | No browser. Rejects engines, tools, tutorials, asset packs, archived and empty repositories, and remakes of commercial titles. It requires a licence file with an SPDX id the catalogue records, reads the README for a demo or Pages link, and keeps the candidate only when that link answers 200 as HTML and holds a canvas or a game script. | the cache, with the demo URL and the `embed` answer |
| `capture` | One Chromium, at most two pages at a time, one page per game, closed the moment it is done. It clicks past a consent wall and a start control, presses Enter, Space and an arrow key, then takes two frames. It keeps the game only when a canvas of at least 320 by 240 is on the page, the frame is neither blank nor flat, and the frame changed after the input. The kept frame becomes `public/shots/<slug>.webp`, 880 by 495, quality 84. | the cache, the WebP files |
| `add` | Writes the survivors into `data/games.json` (description of ten to twenty words from the repository, genre, tags, licence, repo link), one `ok` row into `data/screens.json` and one `allowed` or `blocked` row into `data/frames.json`. It refuses a duplicate slug, title, play URL or repository. | `data/`, `out/bulk-added.json` |

Every answer is kept in `out/bulk-cache.json`, keyed by repository, so a later
run only checks what is new. `report` prints what the cache holds.

## Run the next batch

1. `node tools/ingest/bulk.mjs harvest --pages=3` — add more pages or more
   queries in `TOPICS` and `KEYWORDS` when the pool runs thin.
2. `node tools/ingest/bulk.mjs gate --limit=6000`
3. `node tools/ingest/bulk.mjs capture --limit=1100` — add
   `--workers=1` on a small machine. Two is the maximum by design.
4. `node tools/ingest/bulk.mjs add --target=400 --dry` to read the entries
   first, then without `--dry` to write them.
5. `node tools/site/make-catalogue.mjs && npm test && npm run build`, then
   update the counts in `README.md`, `docs/REPO-MAP.md` and `CHANGELOG.md`,
   run `node tools/ingest/credits.mjs`, and commit.

The browser needs shared libraries that the cloud VM does not install. Unpack
the Ubuntu 24.04 packages into a local prefix and point the loader at them:

```bash
# the libraries Chromium links against, from the noble package index
export LD_LIBRARY_PATH=/tmp/browserlibs/usr/lib/x86_64-linux-gnu
export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
```

A frame is refused when it shows a menu, a logo, a 404 page or a blank canvas,
so the card keeps the Meridian cover and the game is not added. That is the
same bar as the picture pass: **never add a game without a picture of it
playing**, because the catalogue counts every card honestly.

## The older harvest scripts

`harvest-*.mjs`, `verify-fresh.mjs`, `add-harvested.mjs` and the capture
runners in this folder built the first 2,066 games, one source at a time:
js13kGames, itch.io, the jam archives, the Internet Archive and the curated
lists. They still work and each has a header comment. `cards-fill.mjs`,
`og-shots.mjs` and `readme-shots.mjs` are the picture passes and are finished.

## Where things land

- `out/bulk-cache.json`: every repository the pipeline has seen, with the
  answer of each step.
- `out/bulk-candidates.json`: the same rows, read-only, for a look with `jq`.
- `out/bulk-added.json`: the entries the last `add` run wrote.
- `out/fresh-verified.jsonl`, `out/audit.jsonl`, `out/pruned-all.json`: the
  older harvest and audit passes. A pruned slug never comes back.
