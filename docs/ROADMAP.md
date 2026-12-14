# Roadmap

What the catalogue needs next, in the order that gives the most honest games for
the least time.

## Done: itch.io and the Internet Archive

itch.io is the fifth source and the Internet Archive is the sixth.
`harvest-itch.mjs` walks itch.io's HTML5 browse pages at one request every
twelve seconds; `harvest-archive.mjs --wide` reads the Archive's emulator
collections, where every item states a licence and plays in the Archive's own
frame.

Both are worth another run, and both are slow for one reason: the capture.
itch.io and Archive pages take about 40 to 60 seconds each here, and the browser
keeps about one page in two, so 60 games is a few hours of wall clock in one
sitting.

## Tick: the capture cap (1.11.0)

A page now has 40 seconds. Past that it is closed, the browser is replaced and
the row goes back in the queue once. Three hangs end the run and keep what is
done. The queue file is written after every page, so a stopped run loses one
page.

## Tick: a hang is one page's fault (1.12.0)

A browser restart no longer counts toward a stop. Only three hangs in a row
end a capture run. With that rule 30 games came from the queue, against 6 in
1.11.0 with the same page cap.

## Tick: a deeper walk (1.13.0)

The walk now covers pages 1 to 11 of every browse list, plus the **newest** and
**top-rated** lists. Two passes kept 123 games for the queue and did not block.
The queue's weak point is not the walk but the eye review: about half of the
kept pictures are logos, menus or loading screens.

## Tick: the picture is chosen by a rule (1.14.0)

Six frames a game, scored and written to the capture file. A copy of a
commercial game and a page that links a shop are refused by rule. 15 copies and
1 shop front never reached the browser.

## Tried and failed: the click test (1.16.0)

After the first frame the capture clicks the middle of the canvas twice, with a
third click to resume, and measures how the middle changes. It refuses a page
that does not react at all. It does not refuse a title screen whose own
animation moves, and that is most of them: 4 of 26 picks were gameplay.

Reading inside the game iframe crashes the renderer, so the click is aimed from
the top page at the iframe rectangle.

## Tried and failed: reading the page and the centre (1.15.0)

Two signals were added: a start control on the page, and motion in the middle
against motion at the edges. The start check fired 0 times in 28 pages, because
the games draw their start prompt on the canvas inside an itch.io iframe.
Centre motion does not separate a menu with an animated middle from a game.
The hit rate fell from 9 of 29 to 5 of 28.

## Next: the scorer still keeps menus

On a sample of 29 picks, 9 showed the game running. A menu with an animated
background scores like a game. The fix is to read the page as well as the
picture: a start button that is still on screen, or a canvas that only changes
at its edges, should count against a frame.

## Blocked: the browser on heavy pages

The 729 GitHub rows that passed the gate still need a picture. Chromium dies on
their heavy WebGL pages — three pages in a row kill it — so a run keeps about
one page in twenty from that pool. itch.io and Archive pages do not have this
problem.

Two ways out, in order of cost:

1. Run the capture on a machine with more memory, or in short runs with
   `--workers=1 --minutes=15` and accept the slow rate.
2. Skip the browser for a row whose play page is a still picture only: the same
   `og:image` pass the catalogue already uses for a card.

## Next source: jam archives with a JSON index

Gamedev.js and Ludum Dare publish entry lists with play links, and a jam entry
is a game by definition. That is the next source to walk: it answers the
question "is this a game?" before a browser is spent on it.

After that, `*.github.io` sites with a canvas.

## The picture pass

561 cards show a designed cover. The pass stays closed until a source gives a
picture of the play field for those games.

## Never

- No game without a picture of it, or a designed cover when the picture is a
  menu the game itself drew.
- No padding to a round number. A batch that finds 20 games says 20.
- No card style change. Meridian stays as it is.
