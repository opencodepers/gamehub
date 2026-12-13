# GameHub

A catalogue of free, open-source games that run in a browser. No account, no ads, no store
pages: every entry links to a real web build and a public source repository, and you can play it
in the tab or in a new one.

**Live site: <https://opencodepers.github.io/gamehub/>**

![GameHub Discover page](docs/discover.png)

## What you get

- **2000 games**, each with a genre, tags, an SPDX licence, a source link and a card image.
- Some cards are drawn, not photographed: the game's page has no screenshot we can use.
- **Eight genres with shareable URLs**, for example `#/genre/strategy` or `#/genre/board-cards`.
- **Search** with `Ctrl K`, plus a Library and a Wishlist kept in `localStorage`.
- **"Works in this tab"** filter for the games that allow framing; the rest open in a new tab.
- **A paged grid** (24 cards per page) with lazy-loaded screenshots, so a phone stays responsive.
- **An About & credits page** at `#/about` that lists every game with its licence and repository.

![A genre page](docs/genre.png)

![A play page](docs/play.png)

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build in dist/
npm run typecheck
npm test
```

Node 20 or newer. The app is Vite + React + TypeScript, no backend.

Routing is hash based (`#/play/<slug>`, `#/genre/<slug>`, `#/about`), so the site works from a
subdirectory. `dist/404.html` is a copy of `index.html`, and `src/main.tsx` rewrites a path to the
hash, so a deep link such as `/gamehub/play/hexgl` still lands on the right page.

## Add a game

1. **Take a screenshot** of the running build and save it as `public/shots/<slug>.webp`
   (880×495, WebP). It must be your own capture of the playable build. Never invent a thumbnail
   or copy one from a store page.
2. **Add an entry** to `data/games.json`:

```json
{
  "slug": "example-game",
  "title": "Example Game",
  "pitch": "One sentence that says what you do.",
  "description": "Two or three sentences about how it plays.",
  "genre": "Action",
  "tags": ["arcade", "pixel", "short"],
  "repo": "https://github.com/owner/repo",
  "licence": "MIT",
  "playUrl": "https://example.com/play/",
  "embed": true,
  "thumbnail": "shots/example-game.webp",
  "year": 2024,
  "players": "single",
  "added": "2026-12-11"
}
```

- `genre` is one of Action, Platformer, Puzzle, Strategy, RPG, Simulation, Idle, Board & Cards.
- `licence` is an SPDX id from the accepted list in `src/lib/catalogue.test.ts`.
- `added` is the ISO date the entry joined the catalogue. It drives "New this week".
- `embed` is `true` only when the play page allows framing (see the rules below).

3. **Run `npm test`.** The catalogue test fails on a duplicate slug, a missing field, a non-https
   URL, a missing licence or an unknown licence id.

## Where the games come from

One harvester per source, all under `tools/ingest/`, each with a `--dry` mode that prints what it
found and writes nothing. Every harvester deduplicates by repository URL and by play URL against
`data/games.json` and the pool before it writes a candidate.

| Source | Tool | What it takes |
| --- | --- | --- |
| js13kGames, 2012 to 2026 | `harvest-js13k.mjs` | Every entry in the site sitemap, with the licence read from the js13kGames GitHub org |
| GitHub topics `html5-game`, `browser-game`, `phaser`, `babylonjs`, `threejs`, `godot` | `harvest-topics.mjs` | Repos with a live build URL that needs no server or login |
| GitHub topics and jam entries, `game-jam`, Ludum Dare, GMTK | `harvest-jams.mjs` | Jam repos whose play page is on GitHub Pages |
| GitHub search by engine named in the README | `deps.mjs` | Repos that name phaser, kaboom, pixi.js, three, excalibur, melonjs or littlejs and publish a build |
| itch.io free HTML5 games | `harvest-itch.mjs` | Pages that state a free licence or link a repository |
| Curated open-source game lists: Trilarion `opensourcegames`, `awesome-open-source-games`, `awesome-gamedev` | `harvest-lists.mjs` | Table rows that carry a repo, a play link and a readable licence |
| 14 more GitHub topics, `javascript-game` to `shooter-game` | `harvest-topics.mjs --wave2` | Top repos by stars with a live build and an allowed licence |
| Jam archives: js13k by year topic, Gamedev.js, Godot Wild Jam | `harvest-jams.mjs --families jams2` | Jam repos that publish a web build |

After the harvest, `filter.mjs` checks the licence and the play URL, `capture3.inpage.cjs` opens
each page in a browser to prove it loads, and `append.mjs` writes the entries that pass.

## Catalogue rules

An entry is accepted only when all of these are true.

- **Licence.** The code and assets are under an OSI-approved or otherwise free licence: MIT, ISC,
  BSD, Apache-2.0, MPL-2.0, Zlib, Unlicense, CC0, CC-BY-SA, GPL, LGPL or AGPL, recorded as an SPDX
  id. No non-commercial clauses, no Commons Clause, no "source available" licences.
- **Free and open.** Anyone can read the source and play without paying or signing up.
- **A real web build.** The game itself loads in a browser. A desktop download, a video or an
  emulator page that needs ROMs you must supply does not count.
- **Verified URL.** `playUrl` is checked with `curl -sI` before it is added. Anything that answers
  404, 403 or 429, or that needs a login, stays out until it can be verified.
- **Embed decided by headers.** `embed` is `true` only when the response has no
  `X-Frame-Options: DENY|SAMEORIGIN` and no CSP `frame-ancestors` that excludes this site.
  Otherwise the play page shows the screenshot and opens the game in a new tab.
- **No portals.** The `playUrl` is the project's own page, its official itch.io page, or a build
  the project publishes. Ad portals and reposting sites are rejected.
- **No invented metadata.** Titles, years, players and licences come from the repository or the
  project page. If something cannot be established, the game is left out.

## File map

```
data/games.json          the catalogue: one object per game
public/shots/*.webp      screenshots, one per game (880×495)
docs/*.png               screenshots of the app itself, used by this README
src/main.tsx             entry point, path-to-hash rewrite for deep links
src/App.tsx              route switch
src/lib/router.ts        hash router: #/games, #/genre/<slug>, #/play/<slug>, #/about
src/lib/catalogue.ts     data access: featured game, new this week, neighbours, random
src/lib/filters.ts       genre filter, genre slugs, counts
src/lib/search.ts        fuzzy scorer for the search box
src/lib/storage.ts       localStorage helpers for Library and Wishlist
src/collection.tsx       Library/Wishlist context
src/components/          Sidebar, TopBar, SearchBox, Tabs, Hero, GameCard, GameGrid, FilterBar
src/pages/               Discover, Games, Genres, Genre, Collection, Play, About
src/styles/              base.css (tokens), app.css (layout), credits.css (credits table)
src/lib/*.test.ts        search, filters and catalogue rules
.github/workflows/deploy.yml  build, test and deploy to GitHub Pages
```

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`: it installs from the lockfile, runs
`npm test`, builds with `npm run build`, and publishes `dist/` to GitHub Pages with
`actions/upload-pages-artifact` and `actions/deploy-pages`. Pages is set to "GitHub Actions" as
its source, so no `gh-pages` branch is used. The site is served from
<https://opencodepers.github.io/gamehub/>, and the build uses the `/gamehub/` base path.

## Licences

The GameHub code is MIT licensed; see [LICENSE](LICENSE).

**Game assets belong to their own projects.** Each game keeps its own licence and copyright,
recorded in `data/games.json`, shown on its play page and listed in [CREDITS.md](CREDITS.md).
Screenshots in `public/shots/` were taken from the running web builds for identification and
remain the property of their projects. Nothing here re-licenses a game.
