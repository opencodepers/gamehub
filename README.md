# GameHub

[![Release](https://img.shields.io/github/v/release/opencodepers/gamehub?label=release)](https://github.com/opencodepers/gamehub/releases/latest)
[![Deploy](https://github.com/opencodepers/gamehub/actions/workflows/deploy.yml/badge.svg)](https://github.com/opencodepers/gamehub/actions/workflows/deploy.yml)

A catalogue of **3,737 free games that run in a browser** — 2,710 open source, 1,024 free on itch.io, 3 from the Internet Archive. No account, no ads, no store pages. Every entry links to a real web build and to the public repository it comes from.

**Play it: <https://opencodepers.github.io/gamehub/>**

**Download:** [the site as a zip](https://github.com/opencodepers/gamehub/releases/latest/download/gamehub-v1.25.0-site.zip) for any static host, or [the catalogue data as a zip](https://github.com/opencodepers/gamehub/releases/latest/download/gamehub-v1.25.0-catalogue.zip) to reuse the games list. The [release notes](https://github.com/opencodepers/gamehub/releases/latest) say what changed.

![The All games page: 3,737 games, one tab](docs/screens/discover-1440.png)

## What is in it

- **3,737 games**, each with a genre, tags a licence (or `free` for itch.io), a source link and a card image.
- **2,722 of them have a real screenshot** of the play field. The other 1,015 cards show a designed cover, and the reason for each one is recorded in `data/screens.json` and `review/no-picture.md`.
- **Search, filters, collections, a Library and a Wishlist.** The URL keeps the search, the filters and the sort, so a link can be shared.
- **A page per game** with the pitch, the facts, the licence, the source and four games with similar tags.

![A game page: play stage, facts, tags and similar games](docs/screens/game-page-1440.png)

![The catalogue on a phone, 430 px wide](docs/screens/all-games-390.png)

## The catalogue in numbers

| | |
| --- | --- |
| Games | 3,737 |
| Genres | 8: Action 1,767 · Board & Cards 422 · Puzzle 372 · Idle 369 · Simulation 236 · Strategy 213 · Platformer 184 · RPG 174 |
| Collections | 11, each a rule over the data rather than a hand-written list |
| Licences | 22 in use, listed below |

| Licence | Games | Licence | Games |
| --- | ---: | --- | ---: |
| MIT | 1,842 | GPL-3.0-or-later | 11 |
| free (itch.io pages) | 1,024 | Zlib | 7 |
| ISC | 239 | CC-BY-4.0 | 6 |
| GPL-3.0-only | 215 | BSD-2-Clause | 5 |
| Apache-2.0 | 108 | CC-PDM-1.0 (Internet Archive) | 3 |
| AGPL-3.0-only | 77 | LGPL-3.0-only, GPL-2.0-or-later, LGPL-2.1-only, NGPL, CC-BY-SA-4.0 | 1 each |
| Unlicense | 60 | | |
| GPL-2.0-only | 39 | | |
| CC0-1.0 | 26 | | |
| BSD-3-Clause | 25 | | |
| AGPL-3.0-or-later | 23 | | |
| MPL-2.0 | 22 | | |

Every game keeps its own licence. GameHub only records it and links to the source.
An itch.io page states a price, not a licence, so its entry says `free` and names the author and the page.

## How the catalogue is built

The catalogue comes from seven sources. Each one answers a different question, and a row keeps the source that found it.

| Source | What it is | Found by |
| --- | --- | --- |
| GitHub search | Repositories under a game topic, a game phrase or a game-shaped description | `bulk.mjs harvest --source=search` |
| js13kGames organisation and archive | Every entry of the 13 kB jam, each with the jam's own play page; the archive by year, with a source repository and a stated licence | `bulk.mjs harvest --source=org`, `harvest-js13k.mjs`, `merge-js13k.mjs` |
| Jam topics | `js13k`, `ludum-dare`, `ggj`, `game-jam`, `gamedevjs` repositories | `bulk.mjs harvest --source=jam` |
| Ludum Dare by year | Entry lists from the ldjam.com JSON API, event by event (events 1 to 60 walked); titles and play links come from the jam itself | `harvest-ldjam.mjs`, `merge-ldjam.mjs` |
| GitHub code search | A real `index.html` under `dist/` with a canvas or a loop | `bulk.mjs harvest --source=build` |
| GitHub extra topics, phrases and open-source lists | Idle, incremental, clicker, card, board, dice, solitaire, mahjong and jam-year topics, plus four curated lists not read before | `harvest-extra.mjs`, `harvest-lists-extra.mjs`, `merge-pool.mjs` |
| itch.io HTML5 pages | Free games that itch.io says run in a browser, with a named author; a deeper walk per tag, interleaved so the Idle, Board & Cards, Simulation and Strategy tags are walked first | `harvest-itch.mjs`, then `bulk.mjs import` |
| Internet Archive software library | Emulator items that state a licence, name a creator and play in the Archive's frame | `harvest-archive.mjs --wide`, `merge-archive.mjs`, then `bulk.mjs import` |

1. **Harvest.** `tools/ingest/bulk.mjs harvest --source=all` reads four GitHub pools: the GitHub search over 114 topics, 79 keyword phrases and 6 description phrases — a capped query is sliced by star band and by year of the last push, so one query gives many thousand rows — the js13kGames organisation, the jam topics (`js13k`, `ludum-dare`, `ggj`, `game-jam`, `gamedevjs`), and the code search for a `dist/` build with a canvas. Each row keeps its source. `tools/ingest/harvest-itch.mjs` walks itch.io's own HTML5 browse pages, in its genres and tags, and keeps a game only when the listing says free, the page names its author and the page plays in a browser; `bulk.mjs import` then puts those rows in the same cache, and the same gate, capture and add steps take them. Older scripts in `tools/ingest/` read the Internet Archive and the big curated lists. All of them write to `tools/ingest/out/`.
2. **Gate.** `bulk.mjs gate` reads the repository, not the page: it wants a real build (an `index.html` with a canvas and a game engine or a loop in its scripts), a licence file, a demo or Pages link that answers 200 with a canvas or a DOM game (a script, a button and game words), and a game — not an engine, an engine example, a template, a tool, a tutorial, an asset pack, a portfolio, a blank canvas or a remake. The **word guard** (`tools/ingest/wordguard.mjs`) is the first check in the worker and the same guard runs in `add`: it refuses an engine demo, editor, template, tutorial, portfolio, blank canvas, tool, bot, shop front, or a port or copy of a commercial game, with the reason recorded on the cache row. `verify-fresh.mjs` does the same for the older harvest. Every answer is cached in `out/bulk-cache.json`, so a later run only checks what is new.
3. **Play check.** `bulk.mjs capture` opens the survivors in Chromium, two pages at a time, clicks past the start screen and keeps the game only when a canvas draws and the frame changes after input. `bulk.mjs add` then writes the entry. The picture pass `capture --upgrade` walks only cards that still show the designed tile; `--shard=i/n` splits that queue into fixed slices, `--reverse` starts from the newest card and `--fresh` keeps to rows that never had a browser pass. The click rule, frame rule, page-only hang rule, 20-page browser restart and 35-minute clean stop are the same in every pass. `add-harvested.mjs` does the same for the older harvest and refuses lists, editors, starter projects and other pages that are not games. Designed cards the queue pass keeps refusing get a second path in `rescue.mjs`: a longer wait with no click on the direct play URL, one click centre, one click at the Play position, the GitHub raw `index.html` page, and the itch.io page screenshot gallery (marked as a page image, not a live capture). Every method keeps the same frame checks and capture rules; see `tools/ingest/README.md`.
4. **Picture pass.** `og-shots.mjs` reads the page's own `og:image`; `readme-shots.mjs` reads the images in the repository README. A logo, badge, social card, avatar or banner is refused, and so is anything under 300 px wide.
5. **Cook.** Each kept picture becomes WebP at 1280 px wide, quality 82, in `public/shots/<slug>.webp`.
6. **Audit.** `audit-live.mjs` fetches all 3,737 play pages again, `audit-recheck.mjs` retries the ones that failed, and `prune-audit.mjs` removes what no longer plays, with a written reason per entry. A pruned slug can never come back through a later top-up.

Tests guard the bar: no duplicate play URL, slug or title, no game without a licence, no card picture narrower than 300 px, no title that reads like a list or a repository handle, and never fewer than 3,700 games or 2,722 real pictures.

## Run it

```bash
npm install
npm run dev       # local dev server
npm test          # Vitest
npm run build     # typecheck, then build into dist/
```

Node 20 or newer. Vite + React 18 + TypeScript. No backend and no database: the app reads the JSON files in `data/` at build time.

`npm run build` also writes `dist/sitemap.xml` and `dist/robots.txt` from `data/games.json`, so a new game is in the sitemap on the next build. The site is deployed to GitHub Pages by GitHub Actions on every push to `main`.

## Add a game

The shortest route is to edit the data by hand:

1. Add an entry to `data/games.json`:

   ```json
   {
     "slug": "my-game",
     "title": "My Game",
     "pitch": "One sentence a player reads first.",
     "description": "Two or three sentences about the game.",
     "genre": "Puzzle",
     "tags": ["puzzle", "browser", "open source"],
     "repo": "https://github.com/owner/my-game",
     "licence": "MIT",
     "playUrl": "https://owner.github.io/my-game/",
     "embed": false,
     "thumbnail": "shots/my-game.webp",
     "year": 2026,
     "players": "single",
     "added": "2026-12-13"
   }
   ```

   `genre` is one of the eight genres. `licence` is an SPDX id. `playUrl` must be https and must actually play. `embed` is `true` only when the page allows being shown in a frame. `players` is `single`, `multi` or `both`.

2. Add one row to `data/screens.json`:

   ```json
   { "slug": "my-game", "status": "recaptured", "reason": "readme screenshot" }
   ```

   `status` is `ok` or `recaptured` when the card has a real picture, and `menu` or `placeholder` when it shows a designed cover. `reason` says why.

3. Put the picture at `public/shots/my-game.webp` — WebP, 1280 px wide, quality 82, under 120 kB.
4. Run `npm test` and `npm run build`. If a rule fails, the test names the entry.

The longer route is the pipeline itself: `tools/ingest/harvest-*.mjs`, then `verify-fresh.mjs`, then `add-harvested.mjs`. [docs/REPO-MAP.md](docs/REPO-MAP.md) follows one game from a source to a card.

## The repository

| Folder | What is in it |
| --- | --- |
| `src/` | The app: pages, components, and the small library that reads the data. |
| `data/` | The catalogue itself: `games.json`, `screens.json`, `collections.json`, `links.json`. |
| `public/shots/` | One WebP picture per game that has one. Served as `/gamehub/shots/<slug>.webp`. |
| `tools/ingest/` | The harvest, check, picture and prune pipeline. About 50 scripts, each with a header comment. |
| `tools/site/` | `build-seo.mjs`, which writes the sitemap and robots file during the build. |
| `tools/check/` | `links.mjs`, which re-checks every play URL and writes `data/links.json`. |
| `docs/` | Screenshots for this page, and the repository map. |
| `.github/workflows/` | `deploy.yml` publishes the site to Pages; `release.yml` builds it on a `v*` tag and attaches the site zip and the catalogue zip to the release. |
| `CHANGELOG.md` | Every released version, in Keep a Changelog format. The release workflow takes its notes from the top section. |

`docs/REPO-MAP.md` lists every ingest script in one line, and shows how a game moves from a source to a card.

## Licence

The catalogue code is MIT. The games are not: each keeps its own licence, shown on its page and in `CREDITS.md`.
