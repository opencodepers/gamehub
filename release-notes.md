## [1.18.0] - 2026-12-14

**The judged set is big enough to teach, and the model still does not clear the
bar.** The catalogue holds **2,346 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.18.0-site.zip` and `gamehub-v1.18.0-catalogue.zip`.

### Added

- **164 more judged pictures**, so `data/frame-labels.json` now holds **261**
  (150 gameplay, 111 menu). They were judged on seven numbered contact sheets
  of 24, and every picture is kept in `data/frame-labelled/`, so a ship no
  longer deletes the set. Ten pictures were left out because the call was not
  clear.
- **A re-measure on the same five folds, grouped by page:**

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 126 | 135 | 48.3% |
| Five nearest neighbours | 157 | 104 | 60.2% |
| The old rule (frame score 0.5 or more) | 129 | 132 | 49.4% |
| Always saying the common label | 150 | 111 | 57.5% |

The model now beats the old rule by 11 points and beats always-menu by 2.7
points, which is 7 pictures out of 261. That is not a real margin, so the pick
still uses the old rule. The folds were not tuned: the same five folds, the same
k of 5, and no second try at another k.

### Changed

- Two walks of itch.io, with the Idle, Board & Cards, Simulation and Strategy
  lists walked first and four pages deeper, kept 88 games for the queue. The
  gate refused 4 store listings and 1 fan game. Five capture runs read 203
  pages and kept 25, against 11 browser restarts in one run: the browser is the
  limit now, not the walk.
- Eye review called 8 of the 25 gameplay: Calculords, Cats are assholes, Inside
  Job, Hold Still Skeleton, Planet Slooper, The Not Very Golden Age Of Piracy,
  Orbles and Engine Tuning Factory. The hit rate is 8 of 25, against 5 of 18 in
  1.17.0.
- Action 1,278 to 1,282, Strategy 143 to 146, Simulation 163 to 164. Idle stays
  at 48 and Board & Cards at 85: the thin lists were walked first, but the
  capture kept no Idle or card game this turn.
- 1,785 games now carry a real screenshot, 561 a designed cover.
