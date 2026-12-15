# Ingest

The catalogue grows by machine: one script, four steps, one JSON cache. Each
step writes what the next reads, so a run can stop and pick up where it left
off.

## `bulk.mjs` — the pipeline

```bash
export github=<your GitHub token>                        # never printed, never written
node tools/ingest/bulk.mjs harvest --source=all          # every source -> out/bulk-candidates.json
node tools/ingest/harvest-itch.mjs --minutes=20           # itch.io HTML5 pages -> out/candidates-itch.json
node tools/ingest/harvest-archive.mjs --wide --pages=2     # Archive items -> out/candidates-archive.json
node tools/ingest/bulk.mjs import                        # those rows join the same cache
node tools/ingest/bulk.mjs gate --limit=6000             # build, licence, demo URL, is it a game
node tools/ingest/bulk.mjs capture --limit=1100          # browser: plays? picture? -> shots
node tools/ingest/bulk.mjs add --target=400              # -> data/*.json
node tools/ingest/bulk.mjs report                        # what the cache holds
node tools/ingest/bulk.mjs all --target=400               # all four, in order
```

| Step | What it does | Writes |
| --- | --- | --- |
| `harvest` | Four sources, one cache, and every row records the source it came from. `search` asks the repository search API under 114 topics, 79 keyword phrases and 6 description phrases (`"html5 game"`, `"browser game"`, `"playable in your browser"`, `"canvas game"`, `"made in 48 hours"`, `"game jam entry"`). The API stops at 1,000 results per query, so a capped query is asked again in six star bands (`0`, `1..2`, `3..9`, `10..49`, `50..499`, `>=500`), and a band that is still capped is asked again per year of the last push, 2013 to now. Each slice is its own search, so one topic can give many thousand rows. `org` lists the js13kGames organisation, where each repository is a jam entry, and adds the jam's own play page. `jam` asks the jam topics `js13k`, `js13kgames`, `ludum-dare`, `ggj`, `game-jam` and `gamedevjs`. `build` uses the code search API for an `index.html` under `dist/` with a canvas or a loop. `--source=all` runs every source. | `out/bulk-candidates.json`, the cache |
| `import` | Reads `out/candidates-itch.json` and puts every itch.io game in the cache with the game page as its source and play URL and the frame build as `embedUrl`. The gate then checks the frame answers and the capture takes the picture from it. | the cache |
| `gate` | No browser, and resumable: `out/gate-progress.json` records every repository and its answer, and a later run skips it. It works in batches of 200 and writes the file after each batch. Before a batch it reads the rate limit and, when fewer than 100 calls are left, sleeps until the reset and counts the wait. A first cheap pass judges the repository from its description, topics, size and a build at the root, `dist/` or `docs/`; the repository tree costs an API call, so only a repository whose own words say it is a game gets one. Then it asks for a real build: an `index.html` at the root, in `dist/`, `build/`, `docs/` or a subfolder the tree finds, with a canvas and a game engine or a game loop in the page or its scripts. It rejects engines, the engine's own examples, templates, tools, tutorials, asset packs, portfolios, archived and empty repositories, and remakes or remasters of commercial titles. Then it requires a licence file with an SPDX id the catalogue records, reads the README for a demo or Pages link, and keeps the candidate only when that link answers 200 as HTML and holds a canvas element. | the cache, with the demo URL, the `embed` answer and the build path |
| `capture` | One Chromium, at most two pages at a time, one page per game, closed the moment it is done. It writes `out/capture-progress.json` after every page (the repository, the answer and the shot file), so a later run skips what is done. Three pages in a row that stop answering mean the browser is spent: it closes that browser, starts a new one, logs the restart and carries on. `--minutes=40` stops cleanly at the wall clock. It clicks past a consent wall and a start control, presses Enter, Space and an arrow key, then takes two frames. It keeps the game only when a canvas of at least 320 by 240 is on the page, the frame is neither blank nor flat, and the frame changed after the input. The kept frame becomes `public/shots/<slug>.webp`, 880 by 495, quality 84. | the cache, the WebP files |
| `frame-features.mjs` | One picture to 324 numbers: a 16 by 16 grey thumbnail, a 4 by 4 by 4 colour histogram, edge density in the middle and at the edges, and the count and cover of large glyph-like blobs. No GPU, and the same code for an old picture and a new one. | an array of 324 numbers |
| `train-frame-model.mjs` | Fits logistic regression and five nearest neighbours on `data/frame-labels.json`, with five folds grouped by page. `--write` saves the better model to `out/frame-model.json`. | `out/frame-model.json`, the accuracy in its head |
| `frame-model.mjs` | Scores one picture with the saved model. The capture calls it for every frame and records `modelScore`; the pick does not read it, because the model did not beat the old rule. | `modelScore` in the capture file |
| `contact-sheet.mjs` | 24 numbered pictures on one page with the title under each, plus a log with the same numbers. Needs a font: `FONTCONFIG_FILE` must point at a config that lists one. | `.jpg` sheets and a `.txt` log |
| `click-measure.mjs` | Visits labelled pages and writes both click numbers to `data/click-measure.json`. `click-eval.mjs` then scores the old rule and the wider rule on the same five folds by page. | `data/click-measure.json` |
| `add` | Writes the survivors into `data/games.json` (description of ten to twenty words from the repository, genre, tags, licence, repo link), one `ok` row into `data/screens.json` and one `allowed` or `blocked` row into `data/frames.json`. It refuses a duplicate slug, title, play URL or repository. | `data/`, `out/bulk-added.json` |

Every answer is kept in `out/bulk-cache.json`, keyed by repository, so a later
run only checks what is new. `report` prints what the cache holds.

The 1.5.0 search pool is mined out: 30,370 repositories there gave 21 real
games, because the pool is mostly engines and demos. The 1.6.0 sources start
where the games are. The js13kGames organisation alone holds more than 2,600
entries, and a jam entry is a game by definition.

## `rescue.mjs` — second picture path for hard designed tiles

When the main `capture --upgrade` pass keeps refusing a designed tile, this
script tries a different method per site. Every method keeps the same bar:
the picture must show the game, not a menu, not a logo, not a loading screen;
the same frame checks are applied (blank, motion, frame score, late start
control). The browser methods keep the same capture rules: 40 s page cap with
the page-only hang rule, a fresh browser after 20 pages, and a 35-minute
clean stop. The methods, one line each:

| Method | One line |
| --- | --- |
| `--method=wait` | Open the game's own direct play URL (the itch frame build for itch.io), wait longer and do not click: frames at 8, 12, 16 and 20 s, best frame by the existing frame score; if the page screenshot is blank but the canvas drew (headless WebGL), the canvas image is read for the same checks. |
| `--method=click-centre` | One click in the middle of the canvas or frame, frames at 3, 8 and 15 s, keep the best frame by the existing frame score; the middle must change after the click. |
| `--method=click-play` | The same single click at the usual Play button position (a visible Play/Start control, else lower centre), frames at 3, 8 and 15 s. |
| `--method=raw` | For GitHub-hosted games: open the raw page path (`index.html`) directly, or the Pages index / a raw render of `index.html` when the play URL is a repo URL; same wait checks. |
| `--method=gallery` | For itch.io cards whose live capture keeps failing: read the game page's own screenshot gallery, take the first image that passes the play-field checks (not a logo, banner, menu or loading screen), downscale it to 880x495 WebP, and mark the screen row `page image, itch page gallery, <genre>` with `source: itch-page-screenshot` so it is known as a page image, not a live capture. |

`--slice=i/n` splits the cards for two processes, `--site=js13k,itch,...`
keeps to one site, `--minutes=35` stops cleanly, `--relaxed` adds a second,
visually reviewed pass for galleries that failed the strict checks, and
`--retryNoGallery` / `--retryWeak` ask a throttled page or a failed gallery
once more. `merge` applies any unapplied keep to `data/screens.json` and
writes the combined log to `out/rescue-progress.json`. A visual review of the
kept gallery pictures is part of the pass: menus, logos, title cards and
banners are reverted with the same tooling and the gallery tries the next
image.

## `harvest-itch.mjs` — the fifth source

itch.io states what a page is, so the walk trusts the page and checks it twice:

```bash
node tools/ingest/harvest-itch.mjs --minutes=20 --pages=3 --max=60
node tools/ingest/harvest-itch.mjs --list          # the browse pages it walks
```

- **Where it walks.** itch.io's own HTML5 browse pages — the free listing first,
then genres (action, platformer, puzzle, strategy, RPG, simulation, card) and
tags (roguelike, tower defense, idle, clicker, shooter, arcade, retro, pixel
art), each with paging.
- **What it keeps.** A game only when the listing states free, the page names an
author, the page plays in a browser (a frame build, not a download), and the
page has a description. Every entry keeps the author, the licence the page
states or `free`, its genres mapped to our eight, and the game page as the play
URL.
- **What it refuses, and logs.** A fan remake of a commercial title, a paid page,
a demo or prototype, an adult page, a page with no play field, a page that reads
like a list or a tool.
- **Politeness.** One request at a time with a twelve-second gap and our own
user agent. A 429 or a 403 is a block: the walk stops, counts it and says so in
`out/itch-stats.json`. It resumes from `out/itch-progress.json`.

## `harvest-archive.mjs` — the sixth source

The Internet Archive's software library plays its items in the Archive's own
emulator, so an item is a game with a frame, not a repository to judge.

```bash
node tools/ingest/harvest-archive.mjs --wide --pages=2
node tools/ingest/harvest-archive.mjs              # the three narrow collections
```

- **Where it reads.** The search API, with `licenseurl:*` in the query, so every
  item already states a licence. `--wide` adds the rest of the emulator
  collections: MS-DOS, Apple, arcade and computer software.
- **What it keeps.** An item only when it names a title and a creator, states a
  licence or a public-domain mark, and its embed page answers 200 as the
  emulator page. The entry keeps the creator, the licence, the item URL and the
  frame; CREDITS.md names both.
- **What it refuses, with a count.** A fan remake of a commercial title, a
  borrow-only or lending item, an item with no licence, an item whose frame does
  not answer.
- **The picture.** The emulator canvas is rescaled or hidden, so the capture
  clips the emulator container, not a canvas element.

## Run the next batch

1. `node tools/ingest/bulk.mjs harvest --source=all` — add more queries in
   `TOPICS`, `KEYWORDS`, `PHRASES`, `JAM_TOPICS` and `BUILD_QUERIES` when a
   pool runs thin, or `--query=<words>` to ask one group. Use `--source=org`,
   `jam` or `build` for one pool. The slicing is automatic: only a capped query
   costs the extra searches.
2. `node tools/ingest/bulk.mjs gate --minutes=40 --batch=200` — `--source`
   keeps the gate and the capture to the pool that was just harvested. Run it
   again to continue: the progress file makes the next run start where the last
   one stopped, and the rate-limit wait keeps it inside the API window.
3. `node tools/ingest/bulk.mjs capture --minutes=40` — add `--workers=1` on a
   small machine. Two is the maximum by design. Run it again to continue: the
   progress file makes the next run start where the last one stopped.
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
