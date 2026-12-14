## [1.17.0] - 2026-12-14

**The picker was taught from the pictures already judged, and it did not earn a
place.** The catalogue holds **2,338 games**, live at
<https://opencodepers.github.io/gamehub/>. The release carries
`gamehub-v1.17.0-site.zip` and `gamehub-v1.17.0-catalogue.zip`.

### Added

- **A labelled set of pictures.** `data/frame-labels.json` holds 97 pictures,
  each with its page, its frame and the label `gameplay` or `menu` (41
  gameplay, 56 menu). Every one was looked at by eye. A picture that was unsure
  stayed out. The rejected pictures are deleted from `public/shots/` at each
  ship, so 35 of them were captured again this turn and labelled again.
- **Fixed descriptors for a picture**, in `tools/ingest/frame-features.mjs`: a
  16 by 16 grey thumbnail, a 4 by 4 by 4 colour histogram, edge density in the
  middle and at the edges, and the count and cover of large glyph-like blobs.
  324 numbers, no GPU, the same code for an old picture and a new one.
- **A trained classifier**, in `tools/ingest/train-frame-model.mjs`: logistic
  regression and five nearest neighbours, with five folds grouped by page so
  pictures of one game never sit on both sides.
- **A numbered contact sheet**, in `tools/ingest/contact-sheet.mjs`: 24 picks on
  one page, numbered, with the title under each, and the same numbers in a log.
  One look now judges 24 picks instead of one.

### Measured

On the 97 labelled pictures, five-fold cross-validation by page:

| Rule | Right | Wrong | Accuracy |
| --- | ---: | ---: | ---: |
| Logistic regression | 47 | 50 | 48.5% |
| Five nearest neighbours | 53 | 44 | 54.6% |
| The old rule (frame score 0.5 or more) | 46 | 51 | 47.4% |
| Always saying the common label | 56 | 41 | 57.7% |

The learned model beats the old rule by 7 points and still loses to a model
that always says "menu". It is **not** used to pick a frame: the old rule stays
in place. Its score is written for every frame as `modelScore` in the capture
file, so a better model can be compared on the same rows.

### Changed

- Two walks of itch.io kept 84 games for the queue; the gate refused 5 store
  listings, 1 fan game and 1 page whose demo did not answer. The capture read 85
  pages and kept 18. Eye review called 5 of the 18 gameplay: Earth ReGen, Yip
  Yap! You're a Kobold Now, Dice Incremental, Bumper to Billions and
  Devil.Milk.Cry. The hit rate is 5 of 18, against 4 of 26 in 1.16.0.
- Action 1,274 to 1,278, Board & Cards 84 to 85, Idle 48 unchanged.
- 1,777 games now carry a real screenshot, 561 a designed cover.
