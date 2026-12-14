# Roadmap

What the catalogue needs next, in the order that gives the most honest games for
the least time.

## Done in 1.9.0: itch.io

itch.io is now the fifth source. `tools/ingest/harvest-itch.mjs` walks its own
HTML5 browse pages at one request every twelve seconds, and 20 games came from
158 pages. The source is worth a second run: its builds are lighter than the
GitHub Pages builds, so the browser keeps far more of them, and the free listing
goes deeper than one turn can walk.

## Blocked: the browser on this machine

729 rows passed the gate and still need a picture. Chromium dies on the heavy
WebGL pages here — three pages in a row kill it — so a run keeps about one page
in twenty from that pool. itch.io builds do not have this problem.

Two ways out, in order of cost:

1. Run the capture on a machine with more memory, or in short runs with
   `--workers=1 --minutes=15` and accept the slow rate.
2. Skip the browser for a row whose play page is a still picture only: the same
   `og:image` pass the catalogue already uses for a card.

## Next source: the Internet Archive

`tools/ingest/harvest-archive.mjs` already reads the Archive's HTML5 collection,
where each item states its licence and its play link. A build there is a game
with a frame, not a repository to judge. This is the next source to walk, and it
answers the licence question better than itch.io does.

After that, the jam archives with a JSON index — Gamedev.js and Ludum Dare
publish entry lists with play links — then `*.github.io` sites with a canvas.

## The picture pass

561 cards show a designed cover. The pass stays closed until a source gives a
picture of the play field for those games.

## Never

- No game without a picture of it, or a designed cover when the picture is a
  menu the game itself drew.
- No padding to a round number. A batch that finds 20 games says 20.
- No card style change. Meridian stays as it is.
