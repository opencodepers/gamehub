# Changelog

All notable changes to GameHub are recorded here.

The format is from [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
