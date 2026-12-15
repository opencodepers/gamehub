# Repository map

Where everything lives, what each script does, and how one game gets from a source to a card.

## The four places

| What | Where | Notes |
| --- | --- | --- |
| The catalogue | `data/games.json` | One object per game: 3,737 of them. An itch.io or Archive entry carries an `author` field and its page URL in `repo`; `outsite` marks a page that refuses framing. The single source of truth for the app and the sitemap. |
| Card review | `data/screens.json` | One row per game: `status` (`ok`, `recaptured`, `placeholder`, `menu`) and a `reason`. |
| Collections and links | `data/collections.json`, `data/links.json` | 11 rules over the data, and the last result of `tools/check/links.mjs`. |
| Pictures | `public/shots/<slug>.webp` | WebP, 880 by 495, quality 84. Served at `/gamehub/shots/<slug>.webp`. 2,722 cards use one. |
| Pipeline scratch files | `tools/ingest/out/` | `bulk-cache.json` (every repository the bulk pipeline has checked), `bulk-candidates.json`, `candidates-*.json`, `fresh-verified.jsonl`, `audit.jsonl`, `pruned-all.json` and the progress files. |
| App code | `src/` | `pages/` one file per route, `components/` the cards, rows and bars, `lib/` data reading, filters, search and routing. |
| Built files | `dist/` | Made by `npm run build`. `sitemap.xml` and `robots.txt` come from `tools/site/build-seo.mjs`. |
| Release notes | `CHANGELOG.md` | Keep a Changelog format, one section per version. The release workflow copies the top section into the GitHub Release. |
| Workflows | `.github/workflows/` | `deploy.yml` builds and publishes Pages on every push to `main`; `release.yml` builds on a `v*` tag and attaches `gamehub-<tag>-site.zip` and `gamehub-<tag>-catalogue.zip` to the release. |

The app reads the data at build time: `src/lib/catalogue.ts` imports `data/games.json`, and `src/lib/screens.ts` imports `data/screens.json`. Nothing is fetched from a server, and there is no backend.

## `tools/ingest/` — every script

Harvest: find candidate games and write `out/candidates-*.json`.

| Script | What it does |
| --- | --- |
| `bulk.mjs` | The current machine: `harvest` asks the GitHub API over 114 topics and 79 keyword phrases, `gate` checks licence, demo URL and that the repository is a game, `capture` opens the play page in a browser and keeps a picture of the play field (`--upgrade` walks the designed cards, with `--shard=i/n`, `--reverse` and `--fresh` choosing which slice and order; the rules are the same), `add` writes the entry. One cache, `out/bulk-cache.json`, so a later run only checks what is new. See [the pipeline](#the-bulk-pipeline). |
| `harvest.mjs` | Reads GitHub search topics, writes `out/candidates.json`. No token needed. |
| `harvest-repos.mjs` | Reads more GitHub topics plus two curated lists, keeps repos with a live web build. |
| `harvest-topics.mjs` | Reads GitHub topics and keeps only repos whose live web build answers. |
| `harvest-named-topics.mjs` | The four topics `html5-game`, `browser-game`, `phaser`, `love2d`; love2d is kept only with a web build. |
| `harvest-new-pools.mjs` | Reads topics not used before and checks each page for a title, a description and a frame. |
| `harvest-js13k.mjs` | Reads the js13kGames archive, year by year. |
| `harvest-itch.mjs` | Reads free HTML5 games on itch.io from its browse lists, tag by tag, depth-interleaved inside priority groups (Idle, Board & Cards, Simulation, Strategy first); the shelf tag is kept on the record. |
| `harvest-jams.mjs` | Reads jam entries that ship a browser build. |
| `harvest-ldjam.mjs` | Reads Ludum Dare entries from the ldjam.com JSON API, event by event (`--from`, `--to`, `--minutes`, `--gap`, per-event resumability). |
| `merge-ldjam.mjs` | Turns `out/candidates-ldjam.json` into cache rows with the jam title, play link and licence. |
| `merge-archive.mjs` | Turns `out/archive-pool.json` into cache rows for the Internet Archive. |
| `merge-gate.mjs` | Merges a gate copy's answers and progress back into the main cache, preferring a pass over a reject. |
| `harvest-archive.mjs` | Reads browser games from the Internet Archive. |
| `harvest-lists.mjs` | Reads the big curated open-source game lists. |
| `harvest-lists-extra.mjs` | Reads the curated lists the earlier passes did not open (awesome-open-source-games-list, awesome-jsgames, All-of-Awesome/awesome-games, awesome-browser-games). |
| `harvest-extra.mjs` | Asks the GitHub search API new topics and phrases: idle, incremental, clicker, card, deck-building, board, dice, solitaire, mahjong, Godot/Phaser/Pixi/Three game topics and jam years. Writes `out/extra-rows.json`. |
| `harvest-forges.mjs` | Tries Codeberg (answer: 429, search refused) and reads SourceHut's public project search; records the answer in `out/forge-report.json`. |
| `merge-pool.mjs`, `merge-extra`, `merge-js13k.mjs` | Put `out/pool-new.json`, `out/extra-rows.json`, `out/list-rows.json`, `out/forge-rows.json` and the js13kGames archive candidates (`out/candidates-js13k-archive.json`, years 2013 to 2025) into the cache as rows the gate judges like any other. |
| `wordguard.mjs` | The word guard the gate and `add` share: refuses an engine demo, editor, template, tutorial, portfolio, blank canvas, tool, bot, shop front, or a port or copy of a commercial game. `bulk.mjs guard` sweeps old pool rows with it and writes `out/guard-sweep.json`. |
| `deps.mjs` | Finds games by the engine or library named in a README, rather than by topic. |
| `js13k.mjs` | Reads the `js13kGames` GitHub organisation and builds the jam play URLs. |
| `licence.mjs` | Reads the licence a repository states, from `package.json` or the licence file. No API. |

Check: prove a candidate really plays.

| Script | What it does |
| --- | --- |
| `filter.mjs` | Keeps candidates with an allowed licence, an https play URL and a live build; writes `out/verified.json`. |
| `verify-fresh.mjs` | Fetches every candidate not yet in the catalogue and keeps the pages that hold a canvas or a game script; writes `out/fresh-verified.jsonl`. |
| `find-demo-urls.mjs` | For pages that never draw a frame, looks for another live play link. |
| `resolve-itch.mjs` | Replaces an itch.io game page with its play frame. |
| `merge.mjs` | Merges harvester output into the capture pool, keeping only allowed licences. |
| `merge-list-candidates.mjs` | Adds the curated-list candidates to the verified pool with their page facts. |

Enter: turn checked pages into catalogue rows.

| Script | What it does |
| --- | --- |
| `add-harvested.mjs` | The main writer. Picks verified pages, refuses lists and tools, writes sourced text and appends to `data/games.json` and `data/screens.json`. Skips every pruned slug. |
| `entries-from-pool.mjs` | Turns captured candidates into entries; keeps only games the capture pass proved load. |
| `add-new-pool.mjs` | Turns the verified new pool plus written pitches into entries. |
| `repo-entries.mjs` | Turns the `repos` pool into entries. |
| `js13k-entries.mjs` | Turns the js13kGames pool into entries. |
| `ldjam-entries.mjs` | Turns the `ldjam` pool into entries. |
| `append.mjs` | Appends authored entries from `out/entries/*.json`. |
| `new-pool-parts.mjs` | Splits the verified pool into writing batches of 25. |
| `words-fetch.mjs` | Gathers the source text for one writing batch. |
| `words-apply.mjs` | Applies one writing batch to the catalogue. |
| `text-audit.mjs` | Builds the worklist for the writing pass. |

Pictures: give a card a real shot.

| Script | What it does |
| --- | --- |
| `capture.mjs` | Plans and runs the screenshot pass, then converts PNG to WebP and rejects blank frames. |
| `rescue.mjs` | Second picture path for designed tiles the main pass keeps refusing: long wait with no click, one click centre, one click at the Play position, GitHub raw `index.html`, and the itch.io page screenshot gallery (marked as a page image); same frame checks and capture rules, with `out/rescue-progress.json`. |
| `capture.inpage.cjs` | Browser runner the chat sandbox calls for the capture step. |
| `capture2.inpage.cjs` | First-frame screenshots for verified candidates. |
| `capture3.inpage.cjs` | Reaches the play field rather than the menu: waits for a canvas or frame to paint. |
| `capture-candidates.inpage.cjs` | Captures candidate frames with no eye in the loop. |
| `capture-emulator.inpage.cjs` | Capture mode for Internet Archive emulator items. |
| `capture-menu.inpage.cjs` | Menu re-capture for games whose card shows a menu. |
| `recapture.inpage.cjs` | Re-captures after clicking the start control. |
| `capture-queue.mjs` | Queues the drawn cards the README picture route gave up on. |
| `placeholder-queue.mjs` | Says which drawn cards to try next. |
| `og-shots.mjs` | Fills a drawn card from the page's own `og:image` or `twitter:image`, with HTTP only. |
| `readme-shots.mjs` | Takes a gameplay shot from the repository README; judges the image itself. |
| `cards-fill.mjs` | Runs the picture passes in order over the cards that have none. |
| `make-sheets.mjs` | Contact sheets for pictures that need an eye. |
| `sheets.mjs` | Contact sheets of candidate shots, many per sheet. |
| `drawn-sheet.mjs` | Review sheet for the drawn tile at real card size. |
| `install-capture-sheet.mjs` | Installs the frames chosen from a capture sheet. |
| `swap-menu-shots.mjs` | Replaces a menu card image with a staged frame, or keeps the old one. |
| `apply-placeholders-pass.mjs` | Writes a placeholder pass into `data/screens.json`. |

Audit and prune: keep the catalogue honest.

| Script | What it does |
| --- | --- |
| `audit-live.mjs` | Fetches every play page and records status, final URL, canvas or script, and page title; writes `out/audit.jsonl`. |
| `audit-recheck.mjs` | Fetches the pages that failed, slowly and three times. |
| `prune-audit.mjs` | Removes what is not a game, with one written reason each, and keeps the full pruned list. |
| `prune-not-games.mjs` | Removes a named list of slugs that are not games, either one `--reason` for all or a `--reasons` file with one line per slug. |
| `credits.mjs` | Regenerates `CREDITS.md` from `data/games.json`. |
| `frame-features.mjs` | One picture to 324 numbers that need no GPU: 16 by 16 grey thumbnail, 4 by 4 by 4 colour histogram, edge density in the middle and at the edges, count and cover of large glyph-like blobs. |
| `train-frame-model.mjs` | Trains and measures the gameplay-versus-menu classifier on `data/frame-labels.json`, five folds grouped by page. `--write` saves the model to `out/frame-model.json`. |
| `frame-model.mjs` | Scores one picture with the saved model. The capture records `modelScore` for every frame; the pick does not use it. |
| `contact-sheet.mjs` | 24 numbered picks on one page with the title under each, and the same numbers in a log. Needs `FONTCONFIG_FILE` to point at a font config. |
| `click.mjs` | The click step shared by the capture and the measurement: click the middle of the game canvas, never a link or a button. |
| `click-measure.mjs` | Visits labelled pages and writes the old and the wider click numbers to `data/click-measure.json`, 45 s per page, fresh browser every 20 pages. |
| `click-eval.mjs` | Scores the old and the wider click rule on the same five page-grouped folds, with the threshold curve and the always-accept and always-refuse lines. |

Support files: `README.md` (the pipeline in short), `fonts/` and `fonts.conf` (fonts for the review sheets), `out/` (scratch output, not committed except where noted).

## The bulk pipeline

`tools/ingest/bulk.mjs` is the machine that grows the catalogue. One run has
four steps, each with its own file, so a stopped run keeps its work.

| Step | Gate | Output |
| --- | --- | --- |
| `harvest` | none: it only collects, from four sources — the repository search over topics, keyword phrases and description phrases, the js13kGames organisation, the jam topics (`js13k`, `js13kgames`, `ludum-dare`, `ggj`, `game-jam`, `gamedevjs`), and the code search for a `dist/` build with a canvas. The search stops at 1,000 results per query, so a capped query is sliced by star band and then by year of the last push; each slice is its own search. Each row keeps its source. | `out/bulk-candidates.json` and the cache: repo, stars, last push, licence, homepage, topics, description, source |
| `gate` | resumable and rate-limit aware: `out/gate-progress.json` holds every answer and is written after each batch of 200; a batch starts only when the core window has calls left, and a low window is waited out and counted. A cheap pass (description, topics, size, a build at the root, `dist/` or `docs/`) refuses most rows before the tree call. Then: a build in the repository: an `index.html` at the root or in `dist/`, `build/`, `docs/` or a subfolder the tree finds, with a canvas and a game engine or a game loop in the page or its scripts; not an engine, the engine's own example, a template, tool, tutorial, asset pack, portfolio or remake; the word guard (`wordguard.mjs`) runs first and refuses an engine demo, editor, template, tutorial, portfolio, blank canvas or a port or copy of a commercial game, with the reason on the cache row; a licence file with an SPDX id the catalogue records; a demo or Pages link that answers 200 as HTML and holds a canvas element or a DOM game (a script, a button and game words) | the demo URL, the build path and the `embed` answer |
| `capture` | one Chromium, two pages at a time, a page per game closed at once; a canvas of 320 by 240 or more, a frame that is not blank or flat, and a frame that changed after input. It is resumable: `out/capture-progress.json` is written after every page, a fresh browser starts on purpose every 20 pages, a hung page closes only itself (the browser is kept; `HANG_RULE=browser` replaces it), and `--minutes` stops cleanly, 35 by default. `--upgrade` takes the existing cards that still show the designed tile, oldest first, and writes each new real picture to `out/upgraded.json`. | `public/shots/<slug>.webp`, 880 by 495; `out/capture-progress.json` |
| `add` | no duplicate slug, title, play URL or repository; a description of ten to twenty words from the repository. It takes a captured keep, or a row that passed the gate with no capture: that one needs the blocklist, a word guard (no tool, bot, library or shop) and a play link that answers 2xx now, and its card gets the designed tile (`screens.json` `placeholder`) until the upgrade pass gives it a real picture. | one row in `games.json`, `screens.json` (`ok` or `placeholder`) and `frames.json` |

```bash
node tools/ingest/bulk.mjs harvest --source=all --pages=3
node tools/ingest/bulk.mjs gate --source=js13k --limit=6000
node tools/ingest/bulk.mjs capture --source=js13k --limit=1100
node tools/ingest/bulk.mjs add --target=400 --dry
node tools/ingest/bulk.mjs report
```

The browser needs the shared libraries the cloud VM leaves out. Unpack the
Ubuntu 24.04 packages into a local prefix and set
`LD_LIBRARY_PATH=/tmp/browserlibs/usr/lib/x86_64-linux-gnu` with
`PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`. `tools/ingest/README.md` has
the short version.

Every repository the pipeline has seen stays in `out/bulk-cache.json` with the
answer of each step, so a second run costs only the new rows. A game that
fails a gate is not added: the card keeps the Meridian cover and the catalogue
counts stay honest.

## How one game gets to a card

Take `08800-space-organizer`, a js13kGames entry. The bulk pipeline follows
the same route, with `bulk.mjs harvest` and `bulk.mjs gate` in place of the
older harvesters.

1. **Source.** `harvest-js13k.mjs` reads the archive and writes the entry into `tools/ingest/out/candidates-js13k-archive.json`, with the jam's own description.
2. **Check.** `verify-fresh.mjs` fetches the play page and writes a row into `out/fresh-verified.jsonl`: status, final URL, whether the page holds a canvas or a script, and the meta description.
3. **Entry gate.** `add-harvested.mjs` picks the row. It rewrites the gallery URL to `https://play.js13kgames.com/<slug>/`, reads the licence from the repository, refuses the entry if the name, slug or play URL already exists, and writes one object to `data/games.json` plus one `menu` row to `data/screens.json`.
4. **Picture.** `og-shots.mjs` reads the page's own `og:image`; if that is a logo or a text card, `readme-shots.mjs` reads the images in the README. A refused card keeps `status: "menu"` and a reason.
5. **Cook.** The kept picture is resized to 1280 px wide and written as WebP quality 82 to `public/shots/08800-space-organizer.webp`.
6. **Card.** The app reads `data/games.json` and `data/screens.json`. `src/components/GameCard.tsx` shows the picture when the status says there is one, and the designed cover when it does not.
7. **Sitemap.** `npm run build` runs `tools/site/build-seo.mjs`, which writes the game's URL into `dist/sitemap.xml` beside the genre and collection pages.
8. **Audit.** Later, `audit-live.mjs` and `audit-recheck.mjs` fetch the page again. If it no longer plays, `prune-audit.mjs` removes it with a reason, and that slug is kept out of every future top-up.
