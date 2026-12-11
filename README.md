# GameHub

A catalogue of free, open-source games that run in a browser. No account, no ads, no store
pages: every entry links to a real web build and a public source repository, and you can play
it in the tab or in a new one.

Live: <https://opencodepers.github.io/gamehub/>

## What is in here

- 150+ games, each with a genre, tags, a licence, a source link and a real screenshot.
- Eight genres with shareable URLs, for example `#/genre/strategy` or `#/genre/board-cards`.
- Search with `Ctrl K`, a Library and a Wishlist kept in `localStorage`, and a "Works in this tab"
  filter for games that allow framing.
- A paged grid (24 cards per page) with lazy-loaded screenshots, so a phone stays responsive.

## Run it

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # production build in dist/
npm run typecheck
npm test
```

The app is a Vite + React + TypeScript single page. Routing is hash based (`#/play/<slug>`), so
it also works when the site is served from a subdirectory. `dist/404.html` is a copy of
`index.html` and `src/main.tsx` rewrites a path to the hash, so deep links survive GitHub Pages.

## Add a game

1. Check the rules below, then add a screenshot to `public/shots/<slug>.webp` (880×495, WebP).
   It must be a real screenshot of the playable build that you took yourself. Never invent a
   thumbnail or copy one from a store page.
2. Add an entry to `data/games.json`:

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

`genre` must be one of Action, Platformer, Puzzle, Strategy, RPG, Simulation, Idle or
Board & Cards. `licence` must be an SPDX id from the accepted list. `added` is the ISO date the
entry joined the catalogue and drives the "New this week" tab.

3. Run `npm test`. The catalogue test fails on a duplicate slug, a missing field, a non-https
   URL, a missing licence or an unknown licence id.

## Catalogue rules

An entry is accepted only when all of these are true:

- **Licence.** The code and assets are under an OSI-approved or otherwise free licence:
  MIT, ISC, BSD, Apache-2.0, MPL-2.0, Zlib, Unlicense, CC0, CC-BY-SA, GPL, LGPL or AGPL
  (SPDX ids). No non-commercial clauses, no Commons Clause, no "source available" licences.
  The licence is recorded in `licence` as an SPDX id.
- **Free and open.** Anyone can read the source and play without paying or signing up.
- **A real web build.** The game itself loads in a browser. "Download the desktop build" or
  "watch a video" does not count, and neither does an emulator page that needs ROMs you must
  supply.
- **Verified URL.** `playUrl` is checked with `curl -sI` before it is added and re-checked in
  later passes. Anything that answers 404, 403 or 429, or that only loads behind a login, is
  left out until it can be verified.
- **Embed decided by headers.** `embed` is `true` only when the response has no
  `X-Frame-Options: DENY|SAMEORIGIN` and no CSP `frame-ancestors` that excludes this site. If
  the game refuses framing, `embed` is `false` and the play page opens it in a new tab.
- **No portals.** The `playUrl` is the project's own page, its itch.io page if that is the
  official release, or a build published by the project. Ad portals and reposting sites are
  rejected.
- **No invented metadata.** Titles, years, players and licences come from the repository or the
  project page. If something cannot be established, the game is left out.

## Licences

The GameHub code (everything in `src/`, the build config and the data schema) is MIT licensed;
see [LICENSE](LICENSE).

**Game assets belong to their own projects.** Each game keeps its own licence and copyright,
recorded in `data/games.json` and shown on its play page. Screenshots in `public/shots/` were
taken from the running web builds for identification purposes and remain the property of their
projects. Nothing here re-licenses a game.
