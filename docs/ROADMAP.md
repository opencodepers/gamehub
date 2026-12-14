# Roadmap

What the catalogue needs next, in the order that gives the most honest games for
the least time.

## Now: finish the gated pool

1,079 rows have passed the gate and are waiting for a browser. At 10 to 15 pages
a minute one 40-minute turn opens about 400 of them and keeps 100 to 150. Each
turn ends with an eye review and an add, never less than 20 games.

The capture is resumable: `tools/ingest/out/capture-progress.json` holds every
page and its answer, so a turn stops with `--minutes=40` and the next one starts
where it stopped. Three bad pages in a row replace the browser; each restart is
logged and counted.

## Next: a better source

The sliced search pool is close to exhausted for games: 8,914 rows gave 346 gate
passes, and the eye keeps about one in ten of the pictures they produce. More
slices would mostly find the same repositories again.

A different source is worth more than more slicing:

- **itch.io**: a game page already names the game, the author and the licence,
  and the HTML5 filter is a real game filter. The API is public.
- **GitHub Pages sites**: a `*.github.io` site with a canvas is a built game
  even when the repository is a build folder only.
- **Game jam archives with a JSON index**: js13kGames has one; Ludum Dare and
  Gamedev.js publish entry lists with play links.
- **The Internet Archive** HTML5 collection, for games whose repository is gone.

## Then: the picture pass

561 cards show a designed cover. The pass is closed until a source gives a
picture of the play field for those games. Do not reopen it for a redesign: open
it only when a real frame can replace a cover, and keep the count honest.

## Never

- No game without a picture of it playing.
- No padding to a round number. A batch that finds 22 games says 22.
- No card style change. Meridian stays as it is.
