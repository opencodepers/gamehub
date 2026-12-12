# Ingest

The catalogue is grown by one pipeline, not by hand. Each step writes a file
the next step reads, so a run can stop and resume.

```
node tools/ingest/harvest.mjs   # GitHub topics -> out/candidates.json
node tools/ingest/filter.mjs    # licence + https + live build -> out/verified.json
node tools/ingest/capture.mjs   # plan -> out/capture-queue.json (or run Chromium)
node tools/ingest/capture.mjs --convert       # PNG -> WebP, rejects blank frames
node tools/ingest/append.mjs    # out/entries/*.json -> data/games.json
```

`npm run ingest` runs harvest, filter and the capture plan. `npm run check:links`
re-checks every play URL and writes `data/links.json` for the About page.

## Sources, in order

1. GitHub topics: `browser-game`, `html5-game`, `javascript-game`, `phaser-game`,
   `godot-html5`, `webgl-game`, `roguelike`, `js13kgames`, `js13k`, `gamedev`,
   plus `topic:game` filtered to repositories with a Pages website.
2. js13kGames entries with a public source repo and a licence.
3. itch.io open-source pages whose repository is public.
4. GitHub Pages sites of classic open-source games and remakes.
5. Open-source text and word games with a web build.
6. Collections (`awesome` lists, OpenGameArt) — opened one entry at a time.

## Rules every entry must pass

- An OSI or free licence with an SPDX id (`harvest.mjs` holds the allow list).
- A source repository.
- An `https` play URL that answers `curl -sIL` with 200 to 399.
- A screenshot taken from that build that shows the play field. A menu, a
  consent banner or a repository page is a reject.
- No duplicate slug, title or play URL.

## Where things land

- `out/candidates.json`: everything the harvest saw.
- `out/verified.json`: licences and links that pass.
- `out/rejects.json`: what failed, with the reason. Kept for the report.
- `out/capture-queue.json`: games that still need a screenshot.
- `out/entries/`: authored entries, one file per batch.
- `out/append-rejects.json`: entries refused at the last gate.

## Capture

`capture.mjs` drives Chromium when `playwright` is installed. Where it is not,
`capture.inpage.cjs` runs inside the chat browser sandbox:

```js
const capture = require('<repo>/tools/ingest/capture.inpage.cjs');
await capture({ page, batch: 0, size: 24 });
```

Then `node tools/ingest/capture.mjs --convert` turns the PNGs into 880x495 WebP
and rejects frames that are blank or one flat colour.
