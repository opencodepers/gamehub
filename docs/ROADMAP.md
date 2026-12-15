# Roadmap

What the catalogue needs next, in the order that gives the most honest games for
the least time.

## Where the new games came from (1.25.0)

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io shelf walk, window 1 (Board & Cards, Simulation, Strategy tags) | 71 new rows | 71 | 55 | 53 |
| itch.io shelf walk, window 2 | 59 new rows | 59 | 48 | 46 |
| itch.io shelf walk, window 3 | 87 new rows | 87 | 55 new | 64 |

163 entries joined: 3,574 to 3,737. By genre: Board & Cards +152, Idle +9,
Strategy +2. Idle 369, Board & Cards 422, Simulation 236, Strategy 213. The
same targeted itch.io shelf walk (`--only`, 12 seconds between requests) with
the same gate gave all 163 entries in three 25-minute windows. Window 3's
`add` also took rows that had passed the gate in an earlier window.
What is left: the itch tag lists are deep and `harvest-itch.mjs` resumes at
the same page; other sources were not walked in 1.25.0.

## The picture pass (1.25.0)

Rules unchanged: middle click rule (0.002), frame rule, page-only hang rule
(40 s page cap, browser kept), fresh browser every 20 pages, 35-minute clean
stop. At most four browser pages ran at once.

602 cards got a real picture (aim 400). Real pictures 2,120 to 2,722;
designed tiles 1,454 to 1,015 (358 menu, 657 placeholder), down 439 while 163
new entries came in with their designed tile; under the 1,100 aim. The
753-row queue was resumed from its progress file and not rebuilt; the queue
pass added 17 upgrades and 461 rows are left (449 cards).

The second path (`rescue.mjs`) added 585 upgrades with different methods per
site: wait 63, click-centre 3, click-play 3, raw `index.html` 1, and the
itch.io page gallery 515. The itch.io page gallery was the best method by far:
it runs only on cards whose live capture keeps failing, takes the first page
gallery image that shows the play field, marks it as a page image (not a live
capture), and every keep was viewed: 144 images on 127 cards were rejected as
menus, logos, titles or banners and the next image was tried.

Next: resume the queue from `capture-progress.json` (461 rows, 449 cards), and
run more `wait` / `click-centre` passes over the remaining designed
non-itch.io cards (the samples gave few keeps, so the gallery stays the
best-yield path for itch.io).

## Where the new games came from (1.24.0)

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io shelf walks (Idle tags; Board & Cards, Simulation, Strategy with `--only`) | 179 new rows | 179 | 133 | 127 |
| js13kGames pass pool (gated in earlier runs) | 41 pooled rows | earlier | 41 | 41 |
| GitHub list, extra and search unanswered rows | 307 rows | 307 | 0 | 0 |

168 entries joined: 3,406 to 3,574. By genre: Idle +66, Board & Cards +61,
Action +40, Puzzle +1. Idle 360, Board & Cards 270, Simulation 236,
Strategy 211. The targeted shelf walk had the best yield: 70 kept candidates
in 25 minutes, 64 entries. The GitHub extra, Ludum Dare, list and Archive
pools were skipped because they gave almost nothing in 1.23.0, and every
unanswered row in the cache failed the gate (0 passed).
What is left: the itch tag lists are deep (34 pages per list) and
`harvest-itch.mjs` resumes at the same page; extra, list, search and js13k
have no unanswered rows that pass the gate.

## The picture pass (1.24.0)

Rules unchanged: middle click rule (0.002), frame rule, page-only hang rule
(40 s page cap, browser kept), fresh browser every 20 pages, 35-minute clean
stop.

83 designed cards got a real picture (aim 400). Real pictures 2,038 to 2,120;
designed tiles 1,454 (368 menu, 1,086 placeholder), up because 168 new
entries entered with their designed tile. The 775-page queue was resumed from
its progress file and not rebuilt.

Why the aim was missed: the queue is the hard tail after 1.23.0's 167
upgrades. Two processes of 2 pages read the queue on disjoint hash slices
(`--shard=i/n`), newest first (`--reverse`) and original rows first
(`--fresh`). The first 35-minute window kept 15 and 24 cards in 365 and 333
pages. The last window read 151 and 169 pages, kept 5 and 2, closed 66 and 57
hangs with the browser kept, replaced 0 browsers and restarted 15 and 9
times. Most refusals were "the middle did not change after a click", "no
canvas on the page" and "page hung twice". A second-pass helper gave the
remaining designed cards 408 `upgrade2:` rows (never entries) to try again;
314 of those rows are still queued.

Next: resume the 736-row queue (734 cards) with `capture --upgrade
--shard=0/2 --fresh` and `--shard=1/2 --fresh`. The 368 menu cards have been
refused under the click and frame rules and stay refused until a rule
changes.

## Where the new games came from (1.23.0)

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io deeper walk (Idle, Board & Cards, Simulation, Strategy tags first) | 1,511 kept; 399 new rows | 399 | 300 | 295 |
| Ludum Dare API by year (events 1 to 60) | 271 candidates; 242 rows | 242 | 74 | 64 |
| GitHub extra topics, phrases and jam years | 1,373 new rows (6,174 in file) | 922 added; 37 browser-rescued | 37 | 37 |
| Internet Archive emulator pool | 12 new rows (180 in pool) | 12 | 5 | 5 |

401 entries joined: 3,005 to 3,406. By genre: Idle +149, Action +129,
Board & Cards +96, Puzzle +8, Simulation +6, Strategy +6, RPG +4,
Platformer +3. Idle 294 and Board & Cards 209 passed their aims (60 and 30).
30 non-games, fan games, demos and copies were pruned with a reason.
What worked: the itch.io tag walk, walked shelf-first and depth-interleaved,
gave 295 entries in a day; the jam API and the extra GitHub queries gave 101,
largely through browser rescue of rows whose play page answers 429 to curl.
What is left in the pool: the itch tag lists are deep (34 pages each) and the
walk resumes at the same page; the GitHub extra gate now awaits only rows the
gate has not seen.

## The picture pass (1.23.0)

Rules unchanged (see the 1.22.0 measurement below): middle click rule, frame
rule, page-only hang rule, fresh browser every 20 pages, 35-minute clean stop.

167 designed cards got a real picture (aim 200). Real pictures 1,871 to 2,038;
designed tiles 1,368 (368 menu, 1,000 placeholder), up because 401 new entries
entered with their designed tile. The queue still holds 775 pages that passed
the gate and show the designed tile; it resumes from the same progress file.

Why the aim was missed: the first windows of the day kept about 20 cards per
35 minutes; the later windows met the hard tail (pages that hang, die three
times, or never change after a click). A second-pass helper gave the 625
existing designed cards with no passing row a browser try again (238 no cache
row, 387 old refused gate rows, plus rows whose browser died or hung); those
rows are marked `upgradeOnly` and never enter the catalogue. The last pair of
runs read 233 and 150 pages, kept 9 and 9, closed 36 and 48 hangs with the
browser kept, replaced 0 browsers and restarted 30 and 8 times.

Next: keep the two shards on the 775-page queue; the click rule refuses 138
of the old designed cards and those stay refused.

## The picture rules measured again (1.22.0)

The 50-card target was missed in 1.21.0 because designed cards often do not
change in the middle after a click. Two candidates were measured on the
labelled sets before any rule change.

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Click, old: middle changes (0.002), 86 pages | 59 | 27 | 68.6% |
| Click, wider: whole picture changes (0.007) | 60 | 26 | 69.8% |
| Click, wider, threshold from other folds | 59 | 27 | 68.6% |
| Click, old OR whole, threshold from other folds | 57 | 29 | 66.3% |
| Click, largest of the four numbers, out of fold | 58 | 28 | 67.4% |
| Click, logistic on four numbers, out of fold | 57 | 29 | 66.3% |
| Frame, old score at 0.5, 261 pictures | 129 | 132 | 49.4% |
| Frame, logistic on 324 features | 126 | 135 | 48.3% |
| Frame, five nearest neighbours | 157 | 104 | 60.2% |
| Frame, always saying the common label | 150 | 111 | 57.5% |

A one-picture gain is not enough, and 5-NN beats the old frame score by 11
points but always-menu by only 2.7. Both rules stay as they are.

With the rules unchanged, one upgrade run read 170 pages in 35 minutes with the
page-only hang rule, a fresh browser every 20 pages (8 fresh browsers), 4
restarts and 27 hangs closed with the browser kept. 49 cards got a real
picture, against an aim of 40. The queue still holds 459 designed cards that
passed the gate and were not walked in this run.

## Where the new games came from (1.22.0)

| Batch | Found | Gated | Passed | Entries |
| --- | ---: | ---: | ---: | ---: |
| itch.io HTML5, 38-minute walk | 96 kept | 96 | 70 | 70 on the turn (210 itch entries with the earlier gated pool) |
| GitHub extra topics, phrases and jam years | 2,101 rows | 1,323 | 33 | 20 |
| js13kGames archive by year (`merge-js13k.mjs`) | 388 rows | 140 | 77 | 8 |
| GitHub older gate-pass pool | — | — | — | 62 |

300 entries joined and 5 dead links were removed: 2,709 to 3,005. By genre:
Action +168, Idle +51, RPG +23, Simulation +15, Puzzle +15, Strategy +10,
Platformer +7, Board & Cards +7. 57 non-games, fan games, demos, collections
and clones were pruned with a reason and their cache rows closed.

## The word guard at the gate (1.21.0)

One rule set (`tools/ingest/wordguard.mjs`) is the first check in the gate
worker and the same guard runs in `add`. It refuses an engine demo, editor,
template, tutorial, portfolio, blank canvas, tool, bot, shop front, and a port
or copy of a commercial game; the reason is recorded on the cache row.
`bulk.mjs guard` swept the old pool too. 1,162 rows were refused: 407 from the
old pool (324 reads like a non-game, 59 no game in the words, 24 port or copy
of a commercial game) and 755 at gate entry (441, 221, 93).

## Where the new games came from (1.21.0)

| Batch | Rows found | Gated | Passed |
| --- | ---: | ---: | ---: |
| Extra GitHub topics and phrases (`harvest-extra.mjs`) | 2,076 | 800 | 19 |
| Extra idle and card queries | — | 631 | 12 |
| Curated lists (`harvest-lists-extra.mjs`) | 624 | 204 | 1 |
| Codeberg and SourceHut (`harvest-forges.mjs`) | 27 | 0 | 0 |
| Internet Archive HTML5 subject | 49 | 0 | 0 |
| itch.io HTML5, deeper walk (three runs) | 584 game pages | 349 | 265 |

584 game pages read, 281 kept, 265 gate passes, 88 entries after review. The
open GitHub topics and the lists gave only 32 gate passes; the itch.io tag
walk (idle, clicker, incremental tags past page 7, card genre past page 17)
gave the rest. Codeberg refused search with 429, SourceHut projects had no
licence and play link, and the Archive's HTML5 items were mostly CC-BY-NC
with no licence recorded.

New games by genre: Action +122, Strategy +39, Idle +37, Board & Cards +19,
Puzzle +14, RPG +12, Simulation +9, Platformer +4 (2,453 to 2,709).

## The hang rule moves to the page (1.21.0)

Three hangs in a row no longer stop an upgrade run: it starts a fresh browser
and continues. Four runs on the oldest designed cards:

| Run | Pages read | Kept | Hangs closed, browser kept | Restarts |
| --- | ---: | ---: | ---: | ---: |
| First (old stop rule) | 36 | 2 | 10 | 4 |
| Second | 62 | 7 | 39 | 25 |
| Third | 80 | 4 | 20 | 34 |
| Fourth | 80 | 5 | 15 | 36 |

18 cards got a real picture in 258 pages. The cap that remains is the middle
click rule: most designed cards do not change in the middle after a click.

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
