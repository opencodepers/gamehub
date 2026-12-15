# Changelog

All notable changes to GameHub are recorded here.

The format is from [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.25.0] - 2026-12-15

**163 new entries took the catalogue to 3,737, and 602 designed cards got a
real picture. The gate and the picture rules did not change.** Live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.25.0-site.zip` and `gamehub-v1.25.0-catalogue.zip`.

### Added

- **163 new entries: 3,574 to 3,737 games (+163, against an aim of +150).**
  By genre: **Board & Cards +152, Idle +9, Strategy +2.**
  Idle now 369, Board & Cards 422, Simulation 236, Strategy 213.
  - **itch.io shelf walks, 163 entries.** `harvest-itch.mjs` walked the same
    Board & Cards, Simulation and Strategy tag lists with `--only`, one
    request every 12 seconds, in three windows. `bulk.mjs import` added 217
    new rows in total (71, 59 and 87); the same gate checked them and
    `bulk.mjs add` wrote the entries. The third window's `add` also took rows
    that had passed the gate in an earlier window.

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io shelf walk, window 1 | 71 new rows | 71 | 55 | 53 |
| itch.io shelf walk, window 2 | 59 new rows | 59 | 48 | 46 |
| itch.io shelf walk, window 3 | 87 new rows | 87 | 55 new | 64 |

### Picture pass: 602 upgrades, 1,015 designed tiles left

**602 cards got a real picture (aim 400).** Real pictures 2,120 to 2,722.
Designed tiles 1,454 to 1,015 (358 menu, 657 placeholder): down 439 while 163
new entries entered with their designed tile. The designed tile count is under
the 1,100 aim.

The rules did not change: middle click rule (0.002), frame rule, page-only
hang rule (40 s page cap, browser kept), fresh browser every 20 pages,
35-minute clean stop. At most four browser pages ran at once across all
processes.

**Queue pass: 17 upgrades.** The 753-row queue was resumed from
`tools/ingest/out/capture-progress.json` and not rebuilt. Two shards (each 2
pages) read about 300 pages. **461 queued rows are left** (142 original, 147
first-pass `upgrade:`, 172 second-pass `upgrade2:`; 449 unique cards),
resumable from the same progress file. The user-facing name for this queue is
the 736-row queue; 753 rows were pending at the start of this pass.

**Second path for designed tiles with no good queue row: 585 upgrades.**
`tools/ingest/rescue.mjs` tried a different method per site, with the same
frame checks (shows the game, not a menu, logo or loading screen):

| Method | What it does | Attempts | Cards won |
| --- | --- | ---: | ---: |
| `wait` | Direct play URL (itch frame build where known), no click, frames at 8, 12, 16 and 20 s, best frame by the existing frame score | 391 | 63 |
| `click-centre` | One click in the middle, frames at 3, 8 and 15 s; the middle must change after the click | 79 | 3 |
| `click-play` | One click at the Play/Start position (or lower centre), frames at 3, 8 and 15 s | 57 | 3 |
| `raw` | GitHub-hosted games: the raw page path (`index.html`) or Pages index, same wait checks | 13 | 1 |
| `gallery` | itch.io cards whose live capture kept failing: the game page's own screenshot gallery, first image that shows the play field, downscaled to 880 by 495 | 724 | 515 |

17 queue upgrades plus 585 second-path upgrades give the 602. **The method
that worked best was the itch.io page gallery: 515 cards.** It is used only
where live capture keeps failing; its screens are marked `page image, itch
page gallery, <genre>` with `source: itch-page-screenshot` so they are known
as page images, not live captures. Every kept gallery picture was viewed on
contact sheets: **144 candidate images on 127 cards were rejected** (menu,
logo, title card or banner), the card was reverted and the gallery tried the
next image.

### Link check result

`npm run check:links`: **3,737 checked, 3,632 live to curl, 105 not answered
by curl (mostly itch.io: status 0 or timeout).** The 105 were opened again one
at a time in a real browser with the retry logic kept (GET retry, slower
second try). **104 loaded with 200 and a play field**, so they are live.
**1 could not be confirmed**: `gh-space-shooter` crashes the headless browser
on load (also unconfirmed in 1.24.0). **No confirmed dead link; nothing
removed.** Of the 163 new entries, 78 were in the curl-failed list and all 78
loaded 200 in the browser; the rest answered curl. `data/links.json` records
3,737 total, 3,737 live, 0 dead, with `gh-space-shooter` listed as
unconfirmed; details are in `tools/check/out/links-report.json`.

### Changed

- `tools/ingest/rescue.mjs`: second picture path with `wait`, `click-centre`,
  `click-play`, `raw` and `gallery`; `--slice`, `--site`, `--minutes`,
  `--workers`, `--relaxed`, `--retryNoGallery`, `--retryWeak`; `merge` writes
  `tools/ingest/out/rescue-progress.json`. Documented in
  `tools/ingest/README.md` and `docs/REPO-MAP.md`.
- README, ROADMAP, REPO-MAP, CREDITS, the test floors (3,700 games, 2,722
  real pictures) and the progress files updated.

## [1.24.0] - 2026-12-15

**168 new entries took the catalogue to 3,574, and 83 designed cards got a
real picture. The gate and the picture rules did not change.** Live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.24.0-site.zip` and `gamehub-v1.24.0-catalogue.zip`.

### Added

- **168 new entries: 3,406 to 3,574 games (+168, against an aim of 3,500).**
  By genre: **Idle +66, Board & Cards +61, Action +40, Puzzle +1.**
  Idle now 360, Board & Cards 270, Simulation 236, Strategy 211.
  - **itch.io shelf walk, 127 entries.** `harvest-itch.mjs` resumed the same
    tag lists (deep pages) at one request every 12 seconds; 179 new rows were
    imported, the gate checked 179 and passed 133, and 127 became entries.
    The Idle-first walks kept 63 Idle entries. One walk was limited with
    `--only` to the Board & Cards, Simulation and Strategy shelves and kept
    70 candidates in 25 minutes; 64 became entries (61 Board & Cards, 3 Idle).
  - **js13kGames pass pool, 41 entries.** 41 rows that had passed the gate in
    an earlier run (40 Action, 1 Puzzle) were still unused in the pool and
    were added with the same `add` step; no new js13k gating was done.
  - **Sources skipped:** GitHub extra, Ludum Dare, the curated lists and the
    Archive gave almost nothing in 1.23.0 once their pools were used. The
    unanswered rows in the cache were checked again (307 rows): 0 passed, so
    no new walk was run there.

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io shelf walks (Idle tags; Board & Cards, Simulation, Strategy with `--only`) | 179 new rows | 179 | 133 | 127 |
| js13kGames pass pool (gated in earlier runs) | 41 pooled rows | earlier | 41 | 41 |
| GitHub list, extra and search unanswered rows | 307 rows | 307 | 0 | 0 |

### Picture pass: 83 upgrades, 1,454 designed tiles left

**83 cards got a real picture (aim 400).** Real pictures 2,038 to 2,120. The
catalogue now has **1,454 designed tiles: 368 menu and 1,086 placeholder**
(up from 1,368 because 168 new entries entered with their designed tile).

The rules did not change: middle click rule (0.002), frame rule, page-only
hang rule (40 s page cap, browser kept), fresh browser every 20 pages,
35-minute clean stop.

The 775-page upgrade queue was resumed from
`tools/ingest/out/capture-progress.json` and not rebuilt. Two processes (each
with 2 pages) ran 35-minute windows on disjoint hash slices (`--shard=i/n`, a
queue-selection option; no rule change). `--reverse` and `--fresh` (only rows
that never had a browser pass) were added to choose which slice is tried
first. A second-pass helper added 408 `upgrade2:` rows for designed cards that
had no queue row yet; those rows never become entries, they only let the
browser try the card again.

Why the aim was missed: the queued pages were the hard tail. The first full
window kept 15 and 24 cards in 365 and 333 pages; the last window read 151
and 169 pages, kept 5 and 2, closed 66 and 57 hangs with the browser kept,
replaced 0 browsers and restarted 15 and 9 times. Most refusals were "the
middle did not change after a click", "no canvas on the page" and "page hung
twice". **736 queued rows are left** (261 original rows, 161 first-pass rows,
314 second-pass rows; 734 unique cards), resumable from the same progress
file.

### Link check result

`npm run check:links`: **3,574 checked, 3,397 live to curl, 177 not answered
by curl (169 itch.io, 8 other).** The 177 were opened again one at a time in a
real browser with the retry logic kept: GET retry, the slower second pass and
`BROWSER_ONLY` notes. **174 loaded with 200 and a play field**, so they are
live. **3 could not be confirmed**: `dunkman`, `gh-space-shooter` and
`inflation-stress-reduction` crash the headless browser on load. **No
confirmed dead link; nothing removed.** `data/links.json` records 3,574
total, 3,574 live, 0 dead, and the unconfirmed list with its reasons is in
`tools/check/out/links-report.json`.

The **34 unconfirmed rows from 1.23.0 were tried once more** (22 WebGL
crashes, 10 rate-limited, 2 waking services): 9 now loaded 200 in the
browser, 23 more answer 200 to curl now, and 2 (`gh-space-shooter`,
`inflation-stress-reduction`) still crash the headless browser.

### Changed

- `bulk.mjs capture`: `--shard=i/n` splits the upgrade queue into fixed
  slices and `--fresh` keeps to rows that never had a browser pass. Queue
  selection only; the click, frame, hang, 20-page restart and 35-minute stop
  rules are untouched.
- README, ROADMAP, REPO-MAP, CREDITS, the test floors (3,500 games, 2,120
  real pictures) and the progress files updated.

## [1.23.0] - 2026-12-15

**401 new entries took the catalogue to 3,406, and 167 designed cards got a
real picture. The gate and the picture rules did not change.** Live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.23.0-site.zip` and `gamehub-v1.23.0-catalogue.zip`.

### Added

- **401 new entries: 3,005 to 3,406 games (+401, against an aim of 3,400).**
  By genre: **Idle +149 (aim 60), Board & Cards +96 (aim 30), Action +129,
  Puzzle +8, Simulation +6, Strategy +6, RPG +4, Platformer +3.**
  Idle now 294, Board & Cards 209, Simulation 236, Strategy 211.
  - **itch.io deeper walk, 295 entries.** The walk now walks the Idle,
    Board & Cards, Simulation and Strategy tags first and depth-interleaves
    them (page 1 of every list, then page 2) so no shelf is left deep-only.
    The shelf a game was found on is kept as a tag, so card and idle games
    land on the right shelf. 1,511 games kept in the progress file; 399 new
    cache rows; the gate checked 399 and passed 300.
  - **Ludum Dare API by year, 64 entries.** `harvest-ldjam.mjs` now walks
    events 1 to 60 with per-event resumability, keeps the jam's own title and
    play link, and `merge-ldjam.mjs` turns the candidates into cache rows:
    271 candidates, 242 rows, the gate checked 242 and passed 74. 59 rows
    whose itch.io play page had answered 429 to curl were confirmed in a real
    browser and passed.
  - **GitHub extra topics, phrases and jam years, 37 entries.** About 47 new
    queries (jam years, GMTK, Godot Wild Jam, Gamedev.js, game-off, GGJ,
    Brackeys, engine names, unused topics) added 1,373 new rows (6,174 in the
    file). The 37 entries came from rows whose play page answered 429 to curl;
    they were loaded in a real browser (a page with a play field and status
    200), marked pass with the reason, and checked with the same `add` step.
  - **Internet Archive emulator pool, 5 entries.** `merge-archive.mjs` put 12
    new rows into the cache; the gate checked 12 and passed 5; 5 educational
    and non-game items were pruned.
  - **30 non-games, fan games and demos were pruned with a reason** and their
    cache rows closed: 20 from itch.io (tools, generators, fan games of
    Pokemon, Digimon, Solo Leveling, Thundercats, Baldi's Basics and Spy x
    Family, a Yahtzee copy, prototypes/demos, adult pages), 5 from the Archive,
    3 from Ludum Dare and 2 from extra GitHub queries.

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io deeper walk | 1,511 kept; 399 new rows | 399 | 300 | 295 |
| Ludum Dare API by year (events 1 to 60) | 271 candidates; 242 rows | 242 | 74 | 64 |
| GitHub extra topics, phrases and jam years | 1,373 new rows (6,174 in file) | 922 added; 37 browser-rescued | 37 | 37 |
| Internet Archive emulator pool | 12 new rows (180 in pool) | 12 | 5 | 5 |

### Measured: the picture rules stay

The two rules were measured again in 1.22.0 and neither candidate beat the
current rule clearly: the wider click rule gains one picture in 86 on the set
(68.6% to 69.8%) and nothing out of fold, and 5-NN beats the old frame score
by 11 points but always-menu by only 2.7 (60.2% against 57.5%). The middle
click rule, the frame rule, the page-only hang rule, the fresh browser every
20 pages and the 35-minute clean stop are unchanged.

### Picture pass: 167 upgrades, 1,368 designed tiles left

**167 cards got a real picture (aim 200).** Real pictures 1,871 to 2,038; the
catalogue now has **1,368 designed tiles (368 menu, 1,000 placeholder)**,
which rose with the 401 new entries that entered with their designed tile.

The queue holds **775 pages** that still show the designed tile, saved in
`tools/ingest/out/capture-progress.json` so the next turn resumes at the same
place. Two shards (oldest-first and `--reverse` newest-first) ran 35-minute
windows. Early windows kept about 20 cards each; the later ones met the hard
tail of the queue. A helper step gave the 625 existing designed cards without
a passing row (238 with no cache row, 387 with an old refused gate row, plus
the rows whose browser died or hung in an earlier pass) a second browser pass
as `upgradeOnly` rows: they never become new entries, they only let the
browser try the card again. The last pair of runs read 233 and 150 pages,
kept 9 and 9 cards, closed 36 and 48 hangs with the browser kept, replaced 0
browsers and restarted 30 and 8 times (mostly after three timeouts in a row).

### Link check result

`npm run check:links`: **3,406 checked, 2,752 live to curl, 654 not answered
by curl.** The 654 rows (646 of them itch.io) were opened again one at a time
in a real browser with the retry logic kept: GET retry, the slower second
pass, and `BROWSER_ONLY` notes. **620 loaded with 200 and a play field**, so
they are live; **34 could not be confirmed**: 22 heavy WebGL pages crash the
headless browser, 10 answered 429 (rate limited), 2 onrender services answered
503 (waking). **No confirmed dead link; nothing removed.** `data/links.json`
records 3,406 total, 3,406 live, 0 dead, and the unconfirmed list with its
reasons is in `tools/check/out/links-report.json`.

### Changed

- `bulk.mjs`: cache writes go to a temp file and are renamed, and a cache read
  retries a short parse failure, so two runs can share the cache safely;
  `capture --upgrade --reverse` walks the queue from the newest card; `add`
  skips `upgradeOnly` rows; the Board & Cards genre words now catch
  `deckbuilder`, `deck-building`, `card game` and `board game` spellings; the
  shelf tag of the list a game was found on counts as a topic for Idle first.
- `harvest-itch.mjs`: tag links are read from absolute and root-relative
  `href`s, the tag shelf is kept first, a blocked listing page is skipped
  instead of ending the run on an error, and the walk is depth-interleaved
  inside priority groups (Idle, then Board & Cards, then Simulation and
  Strategy).
- New scripts: `merge-ldjam.mjs` (Ludum Dare candidates to cache rows),
  `merge-archive.mjs` (Archive pool to cache rows), `merge-gate.mjs` (merge a
  gate copy's answers back, preferring a pass over a reject).
- `bulk.mjs probe` retries an HTTP 429 twice (6 s, 12 s) before refusing a
  row; `harvest-ldjam.mjs` gained `--from`, `--to`, `--minutes`, `--gap`.
- The real-picture test floor moved from 1,871 to 2,038; the catalogue size
  floor moved from 2,050 to 3,400.

## [1.22.0] - 2026-12-15

**300 new entries took the catalogue to 3,005, and 49 designed cards got a
real picture. The picture rules did not change: no measured candidate beat
them clearly.** Live at <https://opencodepers.github.io/gamehub/>. The release
carries `gamehub-v1.22.0-site.zip` and `gamehub-v1.22.0-catalogue.zip`.

### Added

- **300 new entries, 5 dead links removed: 2,709 to 3,005 games (+296).**
  210 free itch.io entries and 90 open-source GitHub entries. By genre:
  **Action +168, Idle +51, RPG +23, Simulation +15, Puzzle +15, Strategy +10,
  Platformer +7, Board & Cards +7.** Idle now 145, Board & Cards 113.
  - **itch.io deeper walk:** one 38-minute walk (191 requests, 6 listing pages,
    185 game pages) kept 96 games; the gate checked 96 and passed 70. The rest
    of the itch entries came from gated rows of the earlier deeper walks.
  - **GitHub extra topics:** 60 new queries (simulation, strategy, idle, cards,
    remaining open topics, GMTK, Godot Wild Jam, Gamedev.js, Ludum Dare and
    game-off years) found 2,101 new rows (4,177 in the file); the gate checked
    1,323 rows and passed 33. 20 entries landed.
  - **js13kGames archive by year:** `merge-js13k.mjs` put 388 archive rows
    (2013 to 2025) into the cache; the gate checked 140 and passed 77. 8 entries
    landed (most archive entries were already held).
  - Every gated row went in at once with its designed tile; no game waited for
    a picture. 57 non-games, fan games, demos, collections and clones found in
    review were pruned with a reason, and their cache rows closed.

### Measured: the picture rules stay

Two candidates were measured on the labelled sets before any rule change.

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| **Click rule, 86 measured pages (41 gameplay, 45 menu), 5 folds by page** | | | |
| Old rule: the middle changes after a click (0.002) | 59 | 27 | 68.6% |
| Wider rule: whole picture changes (0.007, best on the set) | 60 | 26 | 69.8% |
| Wider rule, threshold chosen on the other folds | 59 | 27 | 68.6% |
| Old rule OR whole picture (threshold on other folds) | 57 | 29 | 66.3% |
| Largest change of the four numbers (threshold on other folds) | 58 | 28 | 67.4% |
| Logistic regression on the four click numbers, out of fold | 57 | 29 | 66.3% |
| **Frame rule, 261 labelled pictures (150 gameplay, 111 menu), 5 folds** | | | |
| Old rule: picture score at 0.5 | 129 | 132 | 49.4% |
| Logistic regression on the 324 features | 126 | 135 | 48.3% |
| Five nearest neighbours | 157 | 104 | 60.2% |
| Always saying the common label (menu) | 150 | 111 | 57.5% |

The wider click rule gains one picture in 86 on the set and nothing out of
fold; the nearest-neighbour model beats the old frame score by 11 points but
beats always-menu by only 2.7 points. Neither is a clear win, so the middle
click rule and the frame score still decide. The measured numbers are in
`data/click-measure.json` and `data/frame-labels.json`.

### Measured: the upgrade run

One run on the oldest designed cards, page-only hang rule, two pages at a
time, fresh browser after every 20 pages, clean stop at 35 minutes:

| Pages read | Kept | Hangs closed, browser kept | Browser replacements | Restarts | Fresh browsers |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 170 | 49 | 27 | 0 | 4 | 8 |

**49 cards got a real picture** (aim 40). Real pictures 1,823 to 1,871;
designed tiles 1,134 (399 menu, 735 placeholder).

### Fixed: dead links, checked once by hand each

- **Removed with reasons (4):** `chimeway` (page and repository 404),
  `high-speed` (play link was a Unity Asset Store page), `isowords` (App Store
  landing page, no browser build), `kulon` (site times out).
- **Play link replaced (3):** `dunkman` and `growquickly` now use their
  TIC-80 play pages (`tic80.com/play?cart=1179` and `?cart=964`), which load a
  canvas; `ancientbeast` now uses `www.freezingmoon.org/AncientBeast/` (200,
  the game's own page and app bundle; the old host sits behind a Cloudflare
  check that crashed the headless browser).
- **Kept with a browser note (1):** `still-time` answers 403 to curl (Cloudflare)
  and loads in a browser with a title screen and PLAY (`BROWSER_ONLY` in
  `tools/check/links.mjs`).
- **Live again on retest (4):** `doudizhu`, `gh-space-shooter`,
  `resonance-field` and `home` answer 200 now.

### Fixed: the 10 links the 1.22.0 link check flagged

- **Removed with reasons (1):** `capt-caspian`, whose play link was a Unity
  Asset Store asset pack (404), not a playable build; the repository has no
  live demo.
- **Play link replaced (1):** `js13kgames2021inascent` now uses the jam's own
  player, `play.js13kgames.com/in-ascent/`, which loads four canvases.
- **Kept with a browser note (2):** `renpy-match3` (403 to curl, loads in a
  browser with its player frame) and `home` (itch answers 403 or 429 to curl at
  times, loads in a browser).
- **Live on GET (3):** `doudizhu`, `gh-space-shooter` and `resonance-field`
  refuse HEAD (401 or 405) and answer 200 to a GET; `links.mjs` now retries with
  a GET before calling any link dead, and retries a slug that timed out or met a
  rate limit once more in a slower second pass.

### Link check result

`npm run check:links`: **3,005 checked, 0 dead, 9 rate limited.** Once ten
workers had walked the catalogue, itch.io answered curl with 429 or a timeout
from this runner's address. The 396 rows it declined were opened again in a real
browser one at a time: 387 loaded with 200 (including the five non-itch links
that had timed out), and 9 still answered 429 and count as rate limited, not
dead.

### Changed

- `bulk.mjs add` gives an itch.io row whose gate saw the play field the same
  one-try link check as a `demo 200` row: a 429 on the embed host is the rate
  limit, not a dead link. This cut an add batch from about 35 minutes to 2.5.
- `harvest-extra.mjs` learned new topics, phrases and jam-year queries;
  `merge-js13k.mjs` is new; `harvest-itch.mjs` `--only=` was used for the thin
  shelves.
- The real-picture test floor moved from 1,805 to 1,871.

## [1.21.0] - 2026-12-15

**The word guard now stands at the gate, the walk goes deeper, and 256 new
games join the catalogue.** The catalogue holds **2,709 games** (+256), live
at <https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.21.0-site.zip` and `gamehub-v1.21.0-catalogue.zip`.

### Added

- **The word guard is in the gate.** `tools/ingest/wordguard.mjs` holds one
  rule set shared by the gate and `add`: it refuses an engine demo, editor,
  template, tutorial, portfolio, blank canvas, tool, bot, shop front, and a
  port or copy of a commercial game. The gate runs it as the first check in
  the worker and writes the reason on the cache row; `add` refuses the same
  rows. `bulk.mjs guard` swept the old pool with it. **1,162 rows were
  refused** — 407 from the old pool (324 reads like a non-game, 59 no game in
  the words, 24 port or copy of a commercial game) and 755 at gate entry
  (441, 221 and 93). The pool holds only real candidates after this.
- **DOM games pass the gate.** A page with no canvas but a script, a button
  and game words is accepted as a DOM game (reason `licence, demo 200, DOM
  game`).
- **New sources.** `harvest-extra.mjs` asks 75 new GitHub queries (idle,
  incremental, clicker, card, deck-building, board, dice, solitaire, mahjong,
  Godot/Phaser/Pixi/Three game topics and jam years) and writes 2,076 rows.
  `harvest-lists-extra.mjs` reads four curated lists not opened before (624
  rows). `harvest-forges.mjs` tries Codeberg (429, search refused) and
  SourceHut (27 projects, none with a licence and a play link): 0 rows. The
  Internet Archive HTML5 subject gave 49 items, most CC-BY-NC with no
  licence recorded: 0 added.
- **The itch.io walk goes deeper.** `harvest-itch.mjs` continues past the last
  done page, sorts the idle, clicker, card, board, deck, dice and solitaire
  shelves first, walks tags of kept idle and card games, and takes an
  `--only=` filter for one shelf. Three runs read 584 game pages, kept 281
  and the gate passed 265; after review 88 became entries.
- **A shelf tag decides the thin shelves first.** A page tagged `idle`, `clicker`,
  `incremental`, `card`, `deckbuilder`, `board-game`, `solitaire`, `mahjong`,
  `dice` or `chess` goes to that shelf even when it also fits another genre.

### Measured: the gate and the sources

| Batch | Checked | Passed |
| --- | ---: | ---: |
| Extra GitHub topics and phrases | 800 | 19 |
| Extra idle and card queries | 631 | 12 |
| Curated lists | 204 | 1 |
| itch.io HTML5, three runs | 349 | 265 |

The extra GitHub pools and the lists gave 32 gate passes, a thin return; the
itch.io tag walk gave most of the new entries.

### Measured: the upgrade pass

A run no longer stops on three hangs in a row: it starts a fresh browser and
continues. Four runs on the oldest designed cards, two pages at a time:

| Run | Pages read | Kept | Hangs closed, browser kept | Browser replacements | Restarts |
| --- | ---: | ---: | ---: | ---: | ---: |
| First, stop on three hangs (old) | 36 | 2 | 10 | 0 | 4 (stopped) |
| Second | 62 | 7 | 39 | 0 | 25 |
| Third | 80 | 4 | 20 | 0 | 34 |
| Fourth | 80 | 5 | 15 | 0 | 36 |

**18 cards got a real picture** (1,805 to 1,823; 886 designed tiles remain:
401 menu and 485 placeholder). The aim was 50; the pass kept 18 in 258 pages,
because the middle did not change after a click on most designed cards.

### Changed

- New games: **Action +122, Strategy +39, Idle +37, Board & Cards +19 (need 15),
  Puzzle +14, RPG +12, Simulation +9, Platformer +4** — 177 open-source
  GitHub entries and 88 free itch.io entries.
- Genres now: Action 1,430 · Puzzle 348 · Simulation 215 · Strategy 195 ·
  Platformer 174 · RPG 147 · Board & Cards 106 · Idle 94.
- Two review passes removed 73 entries that were not games, ports, fan games,
  demos or collections; each cache row was closed so it cannot come back.
- The capture keeps a link check short when the gate just loaded the same demo
  (`demo 200`): one try, and a 429 there is the rate limit, not a dead link.

## [1.20.0] - 2026-12-14

**Adding is split from picturing: a game goes in when it passes the gate, and
the browser then upgrades its card.** The catalogue holds **2,453 games**
(+102), live at <https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.20.0-site.zip` and `gamehub-v1.20.0-catalogue.zip`.

### Added

- **Add without a picture.** `bulk.mjs add` now takes a row that passed the
  gate with no browser pass. Its card shows the designed tile, its screen row
  says `placeholder, waiting for the browser pass`, and the About page counts
  it under the designed tiles. Nothing on the tile says "no screenshot".
- **A stricter content gate for those rows.** The old gate, plus the fan and
  commercial blocklist, plus a word guard (no tool, bot, library, template,
  shop or other device), plus a live check that the play link answers 2xx now.
  A review of the 140 rows that came through pruned 39 as not a game or a port
  of a commercial game; the cache rows were closed so they cannot come back.
- **Upgrade pass.** `capture --upgrade` walks the existing cards that still
  show the designed tile, oldest first, and records in
  `tools/ingest/out/upgraded.json` each card that becomes a real picture.

### Measured: the hang rule

A hung page (the 40 s cap) now closes only that page; the browser is kept, and
replaced only when the page will not close. On the same upgrade queue:

| Hang rule | Pages read | Kept | Hangs closed, browser kept | Browser replacements | Restarts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Replace the whole browser (old) | 70 in 20 min | 5 | 0 | 12 | 22 |
| Close the page only (new) | 70 in 21 min | 10 | 6 | 0 | 3 (all planned) |

The two runs read the same number of pages in about the same time, and the
page rule ends with no browser replacement and no run stopped by three hangs.
The page rule stays. The two queues held different rows, so the kept counts
are a sign, not a proof.

### Changed

- One walk with the Idle, Board & Cards, Simulation and Strategy lists twelve
  pages deeper kept 60 games.
- The 102 new games came from the gate-pass pool: GitHub source rows that had
  passed the gate in earlier turns (Simulation +42, Action +22, Idle +9,
  Strategy +10, Puzzle +7, RPG +5, Platformer +5, Board & Cards +2).
- Two upgrade runs read 110 pages and gave 15 cards a real picture. Real
  pictures 1,790 to 1,805; designed tiles 561 to 649.
- Idle 48 to 57, Board & Cards 85 to 87, Simulation 164 to 206, Strategy 146
  to 156.

## [1.19.0] - 2026-12-14

**The two bottlenecks were fixed and measured, and the wider click rule did not
clear the bar.** The catalogue holds **2,351 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.19.0-site.zip` and `gamehub-v1.19.0-catalogue.zip`.

### Added

- **Both click numbers on every frame.** The capture now records `changeStart`
  and `changeKeep` beside `clickStart` and `clickKeep`: the share of a 64 by 64
  grey thumbnail of the whole picture that changes after each click.
- **`click-measure.mjs` and `click-eval.mjs`.** The first visits labelled pages
  and writes both numbers to `data/click-measure.json`; the second scores the
  old rule and the wider rule on the same five folds, grouped by page.
- **A fresh browser on purpose every 20 pages.** The capture closes the old
  browser with all its pages and starts a new one, logged as a fresh browser.
- **A clean stop after 35 minutes by default.** `--minutes=0` keeps the old
  no-limit run. Rows read are written at once, so a later run skips them.

### Measured: the click rule on 86 labelled pages

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Always accept | 41 | 45 | 47.7% |
| Always refuse | 45 | 41 | 52.3% |
| Old rule: the middle changes (0.002) | 59 | 27 | 68.6% |
| Wider rule: the whole picture changes (0.007) | 60 | 26 | 69.8% |

The wider rule gains 1.2 points, one picture in 86. Its threshold of 0.007 was
chosen on the same set, so even that point is generous. It is not clearly
better, so the old rule still decides. Gameplay pages wrongly refused: 21 by
the old rule, 19 by the wider one.

### Changed

- One walk with the Idle, Board & Cards, Simulation and Strategy lists eight
  pages deeper kept 42 games; the gate refused 3 store listings and 1 fan game.
- Two capture runs read 70 pages and kept 15. The fresh browser came up twice in
  each run as planned, but the browser still had to be replaced 17 and 16 times
  and one run ended on three hangs in a row. The review called 5 of the 15
  gameplay: Bug Boy Summer, Wrangle Ranch, Corntacular Spectacular, Critter
  Switcher and Fluto. Hit rate 5 of 15 (33%), against 8 of 25 (32%) in 1.18.0.
- Action 1,282 to 1,286, RPG 129 to 130. Idle stays at 48 and Board & Cards at
  85: no Idle or card page reached the review this turn either.
- 1,790 games now carry a real screenshot, 561 a designed cover.

## [1.18.0] - 2026-12-14

**The judged set is big enough to teach, and the model still does not clear the
bar.** The catalogue holds **2,346 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.18.0-site.zip` and `gamehub-v1.18.0-catalogue.zip`.

### Added

- **164 more judged pictures**, so `data/frame-labels.json` now holds **261**
  (150 gameplay, 111 menu). They were judged on seven numbered contact sheets
  of 24, and every picture is kept in `data/frame-labelled/`, so a ship no
  longer deletes the set. Ten pictures were left out because the call was not
  clear.
- **A re-measure on the same five folds, grouped by page:**

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 126 | 135 | 48.3% |
| Five nearest neighbours | 157 | 104 | 60.2% |
| The old rule (frame score 0.5 or more) | 129 | 132 | 49.4% |
| Always saying the common label | 150 | 111 | 57.5% |

The model now beats the old rule by 11 points and beats always-menu by 2.7
points, which is 7 pictures out of 261. That is not a real margin, so the pick
still uses the old rule. The folds were not tuned: the same five folds, the same
k of 5, and no second try at another k.

### Changed

- Two walks of itch.io, with the Idle, Board & Cards, Simulation and Strategy
  lists walked first and four pages deeper, kept 88 games for the queue. The
  gate refused 4 store listings and 1 fan game. Five capture runs read 203
  pages and kept 25, against 11 browser restarts in one run: the browser is the
  limit now, not the walk.
- Eye review called 8 of the 25 gameplay: Calculords, Cats are assholes, Inside
  Job, Hold Still Skeleton, Planet Slooper, The Not Very Golden Age Of Piracy,
  Orbles and Engine Tuning Factory. The hit rate is 8 of 25, against 5 of 18 in
  1.17.0.
- Action 1,278 to 1,282, Strategy 143 to 146, Simulation 163 to 164. Idle stays
  at 48 and Board & Cards at 85: the thin lists were walked first, but the
  capture kept no Idle or card game this turn.
- 1,785 games now carry a real screenshot, 561 a designed cover.

## [1.17.0] - 2026-12-14

**The picker was taught from the pictures already judged, and it did not earn a
place.** The catalogue holds **2,338 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.17.0-site.zip` and `gamehub-v1.17.0-catalogue.zip`.

### Added

- **A labelled set of pictures.** `data/frame-labels.json` holds 97 pictures,
  each with its page, its frame and the label `gameplay` or `menu` (41
  gameplay, 56 menu). Every one was looked at by eye. A picture that was unsure
  stayed out. The rejected pictures are deleted from `public/shots/` at each
  ship, so 35 of them were captured again this turn and labelled again.
- **Fixed descriptors for a picture**, in `tools/ingest/frame-features.mjs`: a
  16 by 16 grey thumbnail, a 4 by 4 by 4 colour histogram, edge density in the
  middle and at the edges, and the count and cover of large glyph-like blobs.
  324 numbers, no GPU, the same code for an old picture and a new one.
- **A trained classifier**, in `tools/ingest/train-frame-model.mjs`: logistic
  regression and five nearest neighbours, with five folds grouped by page so
  pictures of one game never sit on both sides.
- **A numbered contact sheet**, in `tools/ingest/contact-sheet.mjs`: 24 picks on
  one page, numbered, with the title under each, and the same numbers in a log.
  One look now judges 24 picks instead of one.

### Measured

On the 97 labelled pictures, five-fold cross-validation by page:

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 47 | 50 | 48.5% |
| Five nearest neighbours | 53 | 44 | 54.6% |
| The old rule (frame score 0.5 or more) | 46 | 51 | 47.4% |
| Always saying the common label | 56 | 41 | 57.7% |

The learned model beats the old rule by 7 points and still loses to a model
that always says "menu". It is **not** used to pick a frame: the old rule stays
in place. Its score is written for every frame as `modelScore` in the capture
file, so a better model can be compared on the same rows.

### Changed

- Two walks of itch.io kept 84 games for the queue; the gate refused 5 store
  listings, 1 fan game and 1 page whose demo did not answer. The capture read 85
  pages and kept 18. Eye review called 5 of the 18 gameplay: Earth ReGen, Yip
  Yap! You're a Kobold Now, Dice Incremental, Bumper to Billions and
  Devil.Milk.Cry. The hit rate is 5 of 18, against 4 of 26 in 1.16.0.
- Action 1,274 to 1,278, Board & Cards 84 to 85, Idle 48 unchanged.
- 1,777 games now carry a real screenshot, 561 a designed cover.

## [1.16.0] - 2026-12-14

**The click test is in, and it still does not lift the hit rate.** The
catalogue holds **2,333 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.16.0-site.zip` and `gamehub-v1.16.0-catalogue.zip`.

### Added

- **A click test.** After the first frame the capture clicks the middle of the
  game canvas, waits 1.8 seconds, takes a frame, clicks again, waits, takes
  another, then clicks once more to put a paused game back into play. It scores
  how much the middle changed after the first click, how much it kept changing
  after the second, and it refuses a page whose middle does not change at all.
  A page that changes once and then freezes scores low.
- **A safe click.** Only the game iframe or a canvas is clicked, never a link or
  a button, and a click that takes the page to another URL drops the row.
- **Genre balance in the walk.** The Idle and Board & Cards lists are walked
  first and four pages deeper, because those two shelves are the thin ones.
- 3 games: 2 action games and 1 puzzle.

### Notes

- Per source: **3 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- **The hit rate did not improve.** Before: 5 of 28 picks showed gameplay. After:
  the 10 worst menus were captured again and **0** were refused, and 16 fresh
  picks gave 4 gameplay frames. That is **4 of 26**.
- The clicks now land: Cat Fish Catfish measured 0.23 and 0.19 of centre change,
  Catburglar 0.06 and 0.04. The problem is that an animated title screen changes
  its middle too, so the measure cannot tell it from play.
- Reading inside the game iframe crashes the renderer on this machine
  ("Target crashed"), so the click is aimed from the top page at the iframe
  rectangle. That is also why the start-control check stays silent.
- The walk ran 45 minutes with a 15 second gap and kept 33 games; the copy rule
  refused 1 more fan game. 7 candidates are gated and waiting.

## [1.15.0] - 2026-12-14

**Two more signals for the frame picker, and an honest result: they do not
raise the hit rate.** The catalogue holds **2,330 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.15.0-site.zip` and `gamehub-v1.15.0-catalogue.zip`.

### Added

- **A start-control check.** At the 12 and 18 second frames the capture reads
  the open page (and every frame in it) for a visible button or link whose text
  is Start, Play, Begin and the like, and for a painted panel or dialog over
  most of the play field. A frame with one loses 4 points; a page that still
  shows one at both 12 and 18 seconds is refused.
- **Centre-only motion.** Every frame now records how much its middle changed
  since the frame before and how much its border changed. Middle motion adds up
  to 4.5 points, border motion subtracts up to 1 point, and a frame whose border
  moves three times faster than its middle loses 2.5 more.
- 5 games: 3 platformers and 2 action games.

### Notes

- Per source: **5 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- **The hit rate went down, not up.** Of 29 picked pictures in 1.14.0, 9 showed
  the game running. The same 21 pages, captured again with the new rule, gave
  14 picks and **1** showed the game running. A fresh run of 14 picks gave 4.
  That is **5 of 28 against 9 of 29**.
- The reason is in the data: the start-control check fired **0 times in 28
  pages**. The games run inside an itch.io iframe and draw their start prompt on
  the canvas, so there is no button for the page to find. Menus also animate
  their own middle, so centre motion scores them like gameplay.
- The walk was rate limited once (429 after 6 games) with a 12 second gap, then
  ran clean with a 15 second gap for 44 games.
- The copy and shop blocklist refused **1** more page, a fan game, before the
  browser.
- 25 candidates are gated and waiting for the next capture run.

## [1.14.0] - 2026-12-14

**The picture is chosen by a rule now, not by an eye.** The catalogue holds
**2,325 games**, live at <https://opencodepers.github.io/gamehub/>. The release
carries `gamehub-v1.14.0-site.zip` and `gamehub-v1.14.0-catalogue.zip`.

### Added

- **Six frames per game.** The capture takes a picture at 0, 1.5, 3.5, 7, 12
  and 18 seconds of play and keeps the best one. `tools/ingest/frame-score.mjs`
  scores each frame: change since the frame before, change in the middle since
  the first frame, how many distinct colours, detail in the centre, a flat
  border around one big shape, and a band of text or bars along the top and
  bottom edges. Every frame's score and the reasons against it are written to
  the capture file, so any choice can be read back.
- **A blocklist for copies and shops.** `tools/ingest/blocklist.mjs` refuses a
  title that names a commercial game, and a page that links a Steam, Epic, GOG,
  Humble or Gumroad listing. `blocklist-scan.mjs` applies the same rule to rows
  that were already in the queue.
- 9 games: 7 action and arcade games, 1 narrative game and 1 puzzle.

### Changed

- The phone header wraps instead of scrolling, so the "New this week" label is
  no longer cut at 430 px.
- A page that hung twice in earlier runs is not tried again in a later one: the
  count is kept on the row, so ten dead pages no longer stop every capture run
  after three hangs.

### Notes

- Per source: **9 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- The walk ran its 45 minutes and 226 requests and kept 52 games.
- The blocklist refused **15** candidates without a browser: 14 copies of
  commercial titles and 1 page that linked a store listing. Every one of the 14
  titles is a game an eye review refused in an earlier turn.
- The frame scorer refused **15** candidates as blank, still or unscoreable.
- The scorer is not yet a filter for menus. On a sample of 29 picked pictures,
  **9** showed the game running. Menus and title cards whose background
  animates still score well. The eye review is still needed, and that is the
  next piece of work.

## [1.13.0] - 2026-12-14

**35 more games**, from a fresh walk of itch.io. The catalogue holds **2,316
games**, live at <https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.13.0-site.zip` and `gamehub-v1.13.0-catalogue.zip`.

### Added

- A second itch.io walk, deeper than the first: pages 1 to 11 of the browse
  lists, the genre and tag lists, and two new lists, **newest** and
  **top-rated**. It continued from `out/itch-progress.json`. Two passes, 45 and
  37 minutes, 12-second gap, no block.
- 35 games from the queue: 9 puzzles, 7 action games, 5 platformers, 4
  simulators, 3 strategy games, 3 narrative games, 2 RPGs and 2 idle games.

### Notes

- Per source: **35 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- Walk time: the first pass used all 45 minutes and 226 requests for 72 keeps.
  The second pass reached 51 keeps in 37 minutes before it was stopped at a
  page boundary, because a single listing page held 72 games.
- Capture: 77 pages and 55 keeps in the first pass, then 48 pages and 28 keeps,
  then the ten pages left at the end hung three times in a row and stopped the
  run, as the rule says.
- The queue holds **10** gated candidates. They hung on every try, so the next
  turn needs a new walk more than a longer capture.
- About half of the kept pictures were refused in the eye review: studio
  logos, loading screens, plain menus and fan games of commercial titles.
- Cards and play pages keep the framing from 1.10.0: picture, **Play on
  <site>** in a new tab, and one line that says why.

## [1.12.0] - 2026-12-14

**30 more games**, and a hang now costs one page, not the run. The catalogue
holds **2,281 games**, live at <https://opencodepers.github.io/gamehub/>. The
release carries `gamehub-v1.12.0-site.zip` and
`gamehub-v1.12.0-catalogue.zip`.

### Changed

- A hang no longer counts toward a run. After a page hits the 40-second cap the
  page is closed, its browser is replaced and the row goes back in the queue,
  and the run carries on. Only **three hangs in a row** stop it. The queue file
  is still written after every page.

### Added

- 30 games from the itch.io queue: 6 narrative games, 6 arcade games, 4
  puzzles, 3 simulators, 2 platformers, 2 strategy games and the rest small
  adventures.

### Notes

- Per source: **30 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- The 10-minute drain at the start of the turn ran as before and kept what it
  could.
- The old rule cost 3 hangs and 9 games in 1.11.0 (15 pages, 6 games). This
  rule cost 8 single hangs and no early stop, and the same 15 pages gave 30
  games over four passes.
- The queue holds 3 gated itch.io candidates. No walk was needed.
- Cards and play pages keep the framing from 1.10.0: picture, **Play on
  <site>** in a new tab, and one line that says why.

## [1.11.0] - 2026-12-14

Six more games from the itch.io queue, and a capture that cannot hang for ever.
The catalogue holds **2,251 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.11.0-site.zip` and `gamehub-v1.11.0-catalogue.zip`.

### Added

- A hard cap of 40 seconds per page in the capture. Past that the page is
  closed, the browser is replaced and the row goes back in the queue once; the
  queue file is written after every page. Three hangs end the run, so one bad
  page cannot cost a whole turn.
- 6 games, all from the itch.io queue: 2 narrative games, 2 simulators and 2
  arcade games.

### Notes

- Per source: **6 from itch.io**, 0 from the Internet Archive, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- The target for this turn was 30 games and the turn reached 6. The capture ran
  15 pages and hit the cap three times, which ended the run as the rule says.
  85 itch.io candidates are still waiting in the queue, so the next turn starts
  from a full queue and does no discovery.
- The 10-minute drain at the start of the turn ran as before and kept what it
  could.
- Cards and play pages keep the framing rule from 1.10.0: picture, **Play on
  <site>** in a new tab, and one line that says why.

## [1.10.0] - 2026-12-14

The Internet Archive joins as the sixth source, itch.io goes deeper, and 18
more games are in the catalogue. A page that refuses framing now opens in a new
tab from its card and its play page. The catalogue holds **2,245 games**, live
at <https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.10.0-site.zip` and `gamehub-v1.10.0-catalogue.zip`.

### Added

- `tools/ingest/harvest-archive.mjs --wide`: a walk of the Archive's emulator
  collections over the search API, with `licenseurl:*` in the query so every
  item states a licence. An item is kept only when it names a title and a
  creator, states a licence or a public-domain mark, and its embed page answers
  as the emulator page. Refused with a count: a fan remake of a commercial
  title, a borrow-only or lending item, an item with no licence or no creator.
- `bulk.mjs import` now takes both `candidates-itch.json` and
  `candidates-archive.json`, so both sources walk through the same gate, the
  same capture and the same eye review.
- The capture clips the emulator container for an Archive item, because its
  canvas is hidden or rescaled; an itch build draws in a frame, so the capture
  clips the frame.
- Cards and play pages for a page that refuses framing: the card says **Play ↗**
  and opens the game on its own site, and the play page shows the picture, a
  Play button and one line that says why it opens outside.
- 18 games: 17 from itch.io and 1 from the Internet Archive.

### Notes

- Per source: **17 from itch.io**, **1 from the Internet Archive**, 0 from the
  sliced GitHub search, 0 from the js13kGames archive, 0 from the jam topics, 0
  from the code search.
- itch.io walk so far: 393 requests, 339 game pages read, 194 passed the page
  checks. Refused: 60 paid, 56 with no play field, 18 demos, 5 without a
  description, 3 fan remakes, 2 paid listings, 1 adult page.
- Archive walk: 263 items read in the wide query, 168 candidates. Refused: 67
  with no licence, 14 with no creator, 8 fan remakes, 6 duplicates.
- The target for this turn was 60 new itch.io games and the turn reached 17.
  The limit is the capture, not the source: each page takes 40 to 60 seconds
  here, the browser keeps about one page in two, and it hangs on one page in
  every run. The walk holds 194 itch candidates now, so the next runs start
  from a full queue.
- The 729 gated GitHub rows still wait for a browser; a short drain ran at the
  start of the turn and kept what it could.

## [1.9.0] - 2026-12-14

itch.io joins as the fifth source, and 20 of its free browser games join the
catalogue. The catalogue holds **2,227 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.9.0-site.zip` and `gamehub-v1.9.0-catalogue.zip`.

### Added

- `tools/ingest/harvest-itch.mjs`: a walk of itch.io's own HTML5 browse pages —
  the free listing first, then seven genres and eight tags, each with paging. It
  keeps a game only when the listing says free, the page names its author, the
  page plays in a browser and the page has a description. Every entry carries
  the author, the licence the page states or `free`, its genre and the game page
  as its play URL.
- A list of refusals, each logged with a count: a fan remake of a commercial
  title, a paid page, a demo or prototype, an adult page, a page with no play
  field, a page that reads like a list or a tool.
- Politeness: one request at a time with a twelve-second gap and our own user
  agent. A 429 or a 403 stops the walk and is counted in `out/itch-stats.json`;
  the walk resumes from `out/itch-progress.json`.
- `bulk.mjs import` puts those rows in the same cache, so the same gate, the
  same capture and the same eye review take them. An itch row has no
  repository: the gate checks the frame answers, and the capture takes the
  picture from the game itself, not from the page around it.
- A `free` licence id, for the pages that state a price and no licence, and a
  source rule that accepts a GitHub repository or an itch.io game page and
  nothing else.
- CREDITS.md credits an itch.io game to the author named on its page and to
  itch.io, which hosts the build.
- 20 games, all from itch.io: 12 narrative games, 4 arcade games, 4 puzzles and
  simulators.

### Notes

- Per source: **20 from itch.io**, 0 from the sliced GitHub search, 0 from the
  js13kGames archive, 0 from the jam topics, 0 from the code search.
- The itch walk read **158 game pages**: 60 were paid, 14 had no play field, 10
  were demos, 2 came from a paid listing, 1 was a fan remake of a commercial
  title, and 59 passed the page checks. The browser kept 40 pictures; the eyes
  kept 20. Two 429 answers came at the start of the work; at a twelve-second gap
  no later request was blocked.
- The 729 gated rows that were still waiting for the browser did not move this
turn. Chromium dies on the heavy WebGL pages in this machine — three pages in a
  row kill it, and it restarted 7 times in 20 pages — so 44 pages were tried and
  none was kept. This is a limit of the machine, not a verdict on the games.
- itch.io is worth a second run, slowly: its own pages are lighter than the
  GitHub Pages builds (8 of 10 kept against 0 of 20 here), and the free listing
  has more pages than this turn reached.

## [1.8.0] - 2026-12-14

A gate that runs for hours without losing its place, and 22 more games. The
catalogue holds **2,207 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.8.0-site.zip` for the built site and
`gamehub-v1.8.0-catalogue.zip` for the data only.

### Added

- A resumable gate. `tools/ingest/out/gate-progress.json` records every
  repository and its answer, and is written after each batch of 200. A later
  run skips what it holds: on this batch it skipped 8,914 rows that were already
  checked.
- A rate-limit wait. Before each batch the gate reads `GET /rate_limit`; when
  fewer than 100 calls are left it sleeps until the reset, counts the wait and
  carries on. Nothing is dropped on a 403. This batch needed **0 waits** because
  the cheap test kept the gate inside the window.
- A cheap gate first. A repository is judged from its own description, topics,
  size and a build at the root, `dist/` or `docs/` before any API call; the
  repository tree is fetched only when those words say it may be a game. The
  whole 8,914-row pool was checked in one turn, where 1.7.0 managed 156 rows.
- `--minutes` on the gate as well as on the capture, so each turn stops cleanly.
- 22 games, each with a picture of its play field, a description of ten to
  twenty words, a genre, tags, an SPDX licence and its source. All 22 play
  inside GameHub.

### Notes

- This batch added **22** games from the sliced search pool. The gate passed 346
  of 8,914 rows; the browser kept 226 pictures; the eyes kept 22. The rest
  showed a title card, a blank canvas, a loading card or a UI mock.
- Per source: 22 from the sliced GitHub search, 0 from the js13kGames archive,
  0 from the jam topics, 0 from the code search.
- The 1,079 rows that already passed the gate are still waiting for the browser,
  at about 10 to 15 pages a minute. The picture pass was not reopened: 561
  cards still show a designed cover.

## [1.7.0] - 2026-12-14

A harvest that no longer stops at a thousand rows, and a capture that survives a
page that kills the browser. The catalogue holds **2,185 games**, live at
<https://opencodepers.github.io/gamehub/>. The release comes with
`gamehub-v1.7.0-site.zip` for the built site and `gamehub-v1.7.0-catalogue.zip`
for the data only.

### Added

- Sliced harvest. The search API stops at 1,000 results per query, so a query
  that hits the cap is asked again in six star bands (`0`, `1..2`, `3..9`,
  `10..49`, `50..499`, `>=500`), and a band that is still capped is asked
  again for each year of the last push, 2013 to now. Six description phrases
  (`"html5 game"`, `"browser game"`, `"playable in your browser"`,
  `"canvas game"`, `"made in 48 hours"`, `"game jam entry"`) are asked the
  same way. The pool grew from 33,618 to **46,894** repositories, 13,276 new
  candidates, and `topic:canvas-game` alone returned 6,093 results in 21
  slices where one query used to give 1,000.
- A resumable capture. `out/capture-progress.json` records the repository, the
  answer and the shot file after every page, and a later run skips it. Three
  pages in a row that stop answering, or three that kill the browser, close it
  and start a new one; each restart is logged and counted. `--minutes=40` stops
  the run cleanly at the wall clock, so a long batch can finish over two runs.
- 32 games, each with a picture of its play field, a description of ten to
  twenty words, a genre, tags, an SPDX licence and its source. All 32 allow
  framing and play inside GameHub.

### Notes

- The batch target was 300 new games. It added 32. The slicing found 13,276 new
  candidates and the gate passed 156 of the ones it reached (the tree lookup
  runs out of API calls after about 5,000 rows an hour), so the browser had 209
  pages to open. It kept 237 pictures across the whole run, 149 of them in the
  review sheets, and the eyes kept 32: most of the rest showed a title card, a
  blank canvas, an empty UI card or a wallpaper. This batch had **21 browser
  restarts** over 152 pages; one heavy page still costs a page and sometimes a
  browser.
- The 150 entries that passed the gate in 1.6.0 were opened through the resume.
  26 of them kept a picture, and 21 rows in the progress file came from that
  pool. None of the 26 reached the catalogue this time: each one showed a title
  card, a blank canvas or a page that is not a game.
- The picture pass was not reopened: 561 cards still show a designed cover.

## [1.6.0] - 2026-12-14

A new source for the pipeline, and a stricter gate in front of the browser. The
catalogue holds **2,153 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.6.0-site.zip` for the built site and
`gamehub-v1.6.0-catalogue.zip` for the data only.

### Added

- Three new harvest sources beside the GitHub topic and phrase search, and
  every cached row now records the source it came from:
  - the **js13kGames organisation**, where each of its 2,662 repositories is a
    jam entry and the jam hosts the play page;
  - the **jam topics** `js13k`, `js13kgames`, `ludum-dare`, `ggj`, `game-jam`
    and `gamedevjs`;
  - **code search** for an `index.html` under `dist/` that holds a canvas or a
    loop.
- `harvest --source=org|jam|build|all`, and `gate` and `capture` take the same
  flag, so a batch stays inside the pool it came from.
- 66 games, all js13kGames entries from the organisation archive, each with a
  picture of its play field, a description of ten to twenty words, a genre,
  tags, an SPDX licence and its source. All 66 allow framing, so each plays
  inside GameHub.

### Changed

- The gate is now strict, and it runs before any browser opens. A repository
  must hold a real build: an `index.html` at the root, in `dist/`, `build/`,
  `docs/` or a subfolder the tree finds, with a canvas and a game engine or a
  loop in the page or its scripts. The demo page must answer 200 and hold a
  canvas element, not just a script that loads an engine. Engine
  organisations, engine examples, templates, portfolios, remakes and remasters
  are refused by name.
- The 30,370 rows that the 1.5.0 search had cached were not sent to a browser
  again. The new gate reads them as before: they are a pool of engines and
  demos, and a stricter gate cannot turn them into games.

### Notes

- The batch target was 300 new games. It added 66. Of 3,248 new candidates,
  288 passed the gate (283 from the js13kGames archive, 5 from the jam topics,
  none from code search). The browser kept 92 pictures. 68 showed a real game
  on review; two were refused for a duplicate title, and the rest showed a
  title screen, a blank canvas or a page that is not a game.
- Most repositories under the jam topics hold source only, with no build to
  open, so the new gate refuses them. The code search hits were mostly
  documentation sites with a canvas. The js13kGames archive is the source that
  works: every entry there is a game, and 581 of its repositories were already
  in the catalogue.
- The picture pass was not reopened: 561 cards still show a designed cover.

## [1.5.0] - 2026-12-14

A new machine for growing the catalogue, and the first batch it found. The
catalogue holds **2,087 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.5.0-site.zip` for the built site and
`gamehub-v1.5.0-catalogue.zip` for the data only.

### Added

- `tools/ingest/bulk.mjs`, a repeatable pipeline with four steps: `harvest`
  asks the GitHub API over 114 topics and 79 keyword phrases, `gate` checks the
  licence, the demo link and the repository without a browser, `capture`
  opens the play page in Chromium and keeps only a page that draws and reacts,
  and `add` writes the entry. Every answer is cached in
  `tools/ingest/out/bulk-cache.json`, so a later run only checks what is new.
- 21 games, each with a picture of its play field, a description of ten to
  twenty words from the repository, a genre, tags, an SPDX licence and its
  source. 20 of them allow framing and play inside GameHub; one opens in a new
  tab.
- `tools/ingest/bulk-sheets.mjs`, contact sheets for a batch, so a reviewer can
  judge many pictures at once.
- `tools/ingest/README.md` now leads with the pipeline and how to run the next
  batch; `docs/REPO-MAP.md` follows it step by step.

### Changed

- The catalogue counts follow the data: 2,087 games, 1,526 real screenshots
  and 561 designed covers, in `README.md`, `docs/REPO-MAP.md`,
  `data/meta.json`, `data/first-slice.json` and `public/catalogue.json`.
- `data/frames.json` and `CREDITS.md` are rebuilt for the whole catalogue.

### Notes

Every new entry was checked three times: the gate refused anything without a
licence file, a demo that answers 200 and a repository that is a game; the
capture kept only a page with a canvas that draws a picture and changes after
a click; and every picture was looked at before the entry was written. A game
without a picture is not added. The batch stopped short of the 400 asked for:
of 30,370 repositories harvested, 761 reached a play page in the browser, and
most of those turned out to be libraries, editors, demos and portfolios rather
than games. The next batch needs fresh queries and more pages per query.

## [1.4.0] - 2026-12-14

A second picture pass over the cards that still showed a designed cover. The
catalogue stays at **2,066 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.4.0-site.zip` for the built site and
`gamehub-v1.4.0-catalogue.zip` for the data only.

### Changed

- 11 more cards now show a real picture: the play page was opened with WebGL
  and audio flags, then given a click in the middle of the canvas, Enter,
  Space, an arrow key and a click on any Play, Start, Begin, Continue or Tap
  button, with two seconds after each try. A frame was kept only when it clearly
  differs from the old title screen and shows the game itself.
- The split is now 1,505 real pictures and 561 designed covers, down from 1,494
  and 572. Both numbers come from `data/screens.json`.
- `review/no-picture.md` is rebuilt for the 561 games that kept the drawn tile,
  with one reason per game.

### Notes

Of the 561 left, 382 stay on a title, menu or instructions screen after every
start try, 125 keep an empty canvas even with WebGL enabled, 34 never finish
loading, 10 only link out to a store page, 9 have no usable play frame, and 1
sits behind a consent wall. The crop and size of the new pictures match the old
ones: 880 by 495, centre, WebP quality 84.

## [1.3.0] - 2026-12-14

A picture pass over every card that still showed a designed cover. The
catalogue stays at **2,066 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.3.0-site.zip` for the built site and
`gamehub-v1.3.0-catalogue.zip` for the data only.

### Changed

- 142 cards that showed a drawn tile now show a real picture of the game:
  69 from a screenshot or GIF in the game's own repository, 5 from the play
  page's social image, and 68 from a slow live capture with a longer wait, a
  click to start and a retry after a pause.
- The split is now 1,494 real pictures and 572 designed covers, down from 1,352
  and 714. Both numbers come from `data/screens.json`.
- Every picture is cropped and resized the same way as the old ones: 880 by
  495, centre, WebP quality 84, so the grid stays even.
- `review/no-picture.md` is rebuilt for the 572 games that kept the drawn tile.
  It now gives one reason per game, and each reason is one of the same buckets
  the About page counts.

### Notes

The pass tried the repository first: README images, the `screenshots`, `docs`,
`assets` and `images` folders, and the page's social image. Every candidate had
to be at least 640 px wide. Pictures were rejected when they showed a start
screen, a menu, a logo, cover art, a sprite sheet, an editor, a store page or a
nearly blank canvas, so the drawn tile stayed. Of the 572 left, 114 show an
empty canvas, 16 never finish loading, 6 sit behind a consent wall, 9 only link
out to a store page, and the other 427 stay on a title, menu, instructions or
another screen with no clear play frame. `review/no-picture.md` gives one reason
per game, and `data/screens.json` records the same words.

## [1.2.0] - 2026-12-13

58 new games, and every one of them checked by eye and by hand. The catalogue
holds **2,066 games**, live at <https://opencodepers.github.io/gamehub/>.
The release comes with `gamehub-v1.2.0-site.zip` for the built site and
`gamehub-v1.2.0-catalogue.zip` for the data only.

### Added

- 58 games from GitHub topics and keyword searches, the jam organisations
  (js13kGames), the large curated lists and a second pass over the thin genres:
  match-three and word puzzles, tower defence, city and farm simulations,
  racing, rhythm games, shooters, card games, RPGs and visual novels. Each has
  a captured play-field picture, a ten-to-twenty word description, a genre,
  tags, an SPDX licence and its source repository.
- 46 of the new games allow framing, so they play inside GameHub. The other 12
  are real games that block framing and open in a new tab.

### Changed

- The catalogue counts follow the data: 2,066 games, 1,352 real screenshots and
  714 designed covers, in `README.md`, `docs/REPO-MAP.md`, `data/meta.json`,
  `data/first-slice.json` and `public/catalogue.json`.
- Four short licence ids from the new entries (`GPL-3.0`, `GPL-2.0`,
  `AGPL-3.0`) now state the `-only` SPDX id.
- `data/frames.json` and `data/links.json` were rebuilt for the whole catalogue.

### Notes

The aim was 200 games. The search covered the requested topics, 30 keyword
phrases across the thin genres, the js13kGames organisation, the Game Off
organisations and the large curated lists, then a slow second capture pass over
every page that had failed to draw a play field. Most of what was left in that
long tail was engines, tools, asset packs, store pages and jam pages that only
offer a download, so 58 games passed the bar. The rest of the candidates that
did load were opened and refused by eye.

### Fixed

- Two entries from the 1.1.0 notes that had no place in the licence list were
  kept out again after a text batch brought them back.

## [1.1.0] - 2026-12-13

131 new games, checked one by one, and the whole catalogue audited again.
The catalogue now holds **2,008 games**, live at
<https://opencodepers.github.io/gamehub/>. The release comes with the same two
files as before: `gamehub-v1.1.0-site.zip` for the built site and
`gamehub-v1.1.0-catalogue.zip` for the data only.

### Added

- 131 games from GitHub topics and keyword searches, the jam archives and the
  curated lists: match-three puzzles, tower defence, 2048 variants, card and
  board games, racing, shooters, platformers and idle games. Each one has a
  real screenshot of its play field, a ten-to-twenty word description, a genre,
  tags, an SPDX licence and its source repository.
- 114 of the new games allow framing, so they play inside GameHub. The other 17
  are real games that block framing and open in a new tab.

### Changed

- The catalogue counts in `README.md`, `docs/REPO-MAP.md`, `data/meta.json`,
  `data/first-slice.json` and `public/catalogue.json` follow the data: 2,008
  games, 1,294 real screenshots and 714 designed covers.
- 15 new entries carried a short licence id (`GPL-3.0`, `GPL-2.0`, `AGPL-3.0`).
  They now state the SPDX id the repository means, with `-only`.
- The framing table `data/frames.json` and the link table `data/links.json` were
  rebuilt for every game, new and old.

### Removed

- Two new candidates whose only licence is WTFPL were left out, because the
  catalogue records the SPDX ids on its allow-list and WTFPL is not one of
  them.

### Fixed

- Three new entries said they allowed framing while the header check could not
  tell. They now say they do not, so the play page opens them in a new tab
  instead of showing a blank frame.

## [1.0.0] - 2026-12-13

The first release. The catalogue is built, checked, pictured and published as a
static site, and every game has a licence and a source link.

It holds **1,877 games** and is live at
<https://opencodepers.github.io/gamehub/>.

Two files go with the release:

- `gamehub-v1.0.0-site.zip`: the built site, with `index.html`, the assets, all
the card pictures and `sitemap.xml`. Unzip it on any static host at a path named
`gamehub`, which is what the build uses for its links.
- `gamehub-v1.0.0-catalogue.zip`: the data only, so the catalogue can be reused
in another project. It holds `games.json`, `screens.json`, `frames.json`,
`links.json`, `meta.json`, `collections.json`, `first-slice.json`,
`catalogue.json` and `CREDITS.md`.

### Added

- A catalogue of 1,877 free, open-source browser games, each with a title, a
  pitch, a description, one of eight genres, tags, an SPDX licence, a source
  repository and a play URL.
- A harvest pipeline in `tools/ingest/`: GitHub topics, js13kGames, itch.io
  pages with a public repository, game jams, the Internet Archive and the big
  curated open-source lists.
- A capture pipeline that opens each game, clicks the start control and keeps a
  880x495 WebP of the play field. 1,163 games now have a real picture.
- A framing audit that reads `X-Frame-Options` and
  `Content-Security-Policy: frame-ancestors` from every play page and writes the
  answer to `data/frames.json`. Games that allow framing play inside GameHub;
  games that block it open in a new tab.
- A designed cover for each game with no usable picture: a paper panel with the
  game's initials, so a card never shows a logo, a repository page or a blank
  frame. 714 cards use one, and each reason is recorded in `data/screens.json`.
- Search, genre and tag filters, sort, collections, a Library and a Wishlist.
  The URL carries the search, the filters and the sort.
- A page per game, with the facts, the licence, the source and four games with
  similar tags.
- A release workflow, `.github/workflows/release.yml`, that builds the site on a
  `v*` tag and attaches two zip files to the GitHub Release.
- `gamehub-v1.0.0-site.zip`, the built static site, ready for any static host.
- `gamehub-v1.0.0-catalogue.zip`, the data files only, so the catalogue can be
  reused in another project.

### Changed

- The site wears one design, Meridian: a charcoal ground, white ink, monospace
  labels, hairline rules, a four-step radius scale, and no gradients.
- The home page, the catalogue, the genre pages and the play page share the same
  type scale and the same rules, at 1440 px and at 430 px.
- Licence fields now state the id the repository states. 60 entries were
  corrected against their own licence files.

### Removed

- 123 entries that are not games: tools, editors, generators, asset packs,
  portfolio and landing pages, jam index pages, documentation, empty
  repositories, commercial-game ports and placeholder jam titles. The catalogue
  went from 2,000 entries to 1,877 real games, and every removed slug is kept in
  `tools/ingest/out/pruned-all.json` so it cannot come back.

### Fixed

- A play URL that no longer answers no longer counts: the audit rechecks every
  page and records the ones that were blocked or dead.
- Search no longer matches most of the catalogue on a single letter.
- A deep link reloads on GitHub Pages through the generated `404.html`.

[1.0.0]: https://github.com/opencodepers/gamehub/releases/tag/v1.0.0
