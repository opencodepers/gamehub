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

## The hang rule: close the page, keep the browser (1.20.0)

A hung page (40 s cap) closes only that page now; the browser is replaced only
when the page will not close. Measured on the upgrade queue:

| Hang rule | Pages read | Kept | Hangs closed, browser kept | Browser replacements | Restarts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Replace the whole browser (old) | 70 in 20 min | 5 | 0 | 12 | 22 |
| Close the page only (new) | 70 in 21 min | 10 | 6 | 0 | 3 (all planned) |

The page rule stays: pages read per minute are the same, and no browser is
spent on a hang. `HANG_RULE=browser` brings the old rule back for a test.

## Adding is split from picturing (1.20.0)

A game that passes the gate goes into the catalogue at once, with the designed
tile; the browser pass upgrades cards to real pictures later. The 102 new games
all came from rows that already passed the gate: GitHub source rows from the
earlier pools (Simulation +42, Action +22, Strategy +10, Idle +9, Puzzle +7,
RPG +5, Platformer +5, Board & Cards +2). The browser gave 15 cards a real
picture in two runs.

The picture pass still caps how good the cards look, but it no longer caps how
many games the catalogue has.

## Tried and failed: the wider click rule (1.19.0)

The old click rule refuses a page when the middle of the picture does not change
after a click. The wider rule compares a 64 by 64 grey thumbnail of the whole
picture and accepts a page when the changed share is at least a threshold.
Both were measured on 86 labelled pages (`data/click-measure.json`), five folds
grouped by page:

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Always accept | 41 | 45 | 47.7% |
| Always refuse | 45 | 41 | 52.3% |
| Old rule: the middle changes (0.002) | 59 | 27 | 68.6% |
| Wider rule: the whole picture changes (0.007) | 60 | 26 | 69.8% |

The wider rule gains one picture in 86, and its threshold was picked on the same
set. That is not clearly better, so the old rule still decides. Both numbers
(`clickStart`, `clickKeep`, `changeStart`, `changeKeep`) are recorded on every
frame either way.

## The browser: a fresh one every 20 pages (1.19.0)

The capture now closes its browser on purpose after 20 pages and starts a new
one, and stops cleanly after 35 minutes by default. In two runs the fresh
browser came up twice each time as planned. The browser still had to be
replaced 17 times in one run and 16 in the other, and one run ended on three
hangs in a row: a hang still costs a page, and two hangs in one run close a
row. The walk is not the limit. The browser on itch.io's heavy frames is.

## Tried and failed: a learned picture picker, second measure (1.18.0)

The set grew from 97 to 261 pictures (150 gameplay, 111 menu), all judged on
numbered contact sheets and all kept in `data/frame-labelled/`. The same five
folds, grouped by page, gave:

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 126 | 135 | 48.3% |
| Five nearest neighbours | 157 | 104 | 60.2% |
| The old rule (frame score 0.5) | 129 | 132 | 49.4% |
| Always saying the common label | 150 | 111 | 57.5% |

The model beats the old rule by 11 points and always-menu by 2.7 points. Seven
pictures out of 261 is not a real margin, so the pick keeps the old rule. The
folds were not tuned: same folds, same k, no second try.

## Tried and failed: a learned picture picker (1.17.0)

Three cheap signals had failed, so the picker was taught from the pictures
already judged by eye. `data/frame-labels.json` holds 97 pictures, each with its
page, its frame and the label `gameplay` or `menu`. `frame-features.mjs` turns a
picture into 324 numbers: a 16 by 16 grey thumbnail, a 4 by 4 by 4 colour
histogram, edge density in the middle and at the edges, and the count and cover
of large glyph-like blobs. `train-frame-model.mjs` fits logistic regression and
five nearest neighbours on those numbers, with five folds grouped by page.

Measured on the 97 pictures:

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 47 | 50 | 48.5% |
| Five nearest neighbours | 53 | 44 | 54.6% |
| The old rule (frame score 0.5) | 46 | 51 | 47.4% |
| Always saying the common label | 56 | 41 | 57.7% |

The learned model beats the old rule by 7 points and still loses to a model
that always says "menu". It does not earn a place in the pick, so it does not
change the pick. Its score is written for every frame in the capture file as
`modelScore`, so a later, better model can be compared on the same rows.

What the numbers say: 97 pictures are too few for 324 numbers, and a title
screen and a game share the same low-level look. The next step is more labels,
not a bigger model.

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

## Next: the word guard on the gate itself

The first 140 rows added without a browser pass included 24 that were not games
and 4 that were ports of commercial games. The word guard in `add` caught most;
the eye caught the rest. The next step is to put the same word guard into the
gate, so such a row is refused before it joins the pool, and to give the
gate-only path one more check: a canvas on the play page that the gate has seen
itself.

The wider click rule and the learned picture picker both stay out: neither beat
the bar on the labelled set.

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
