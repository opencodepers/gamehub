// The honest score of both click rules on the measured labelled pages.
//
//   node tools/ingest/click-eval.mjs            # report
//   node tools/ingest/click-eval.mjs --threshold=0.02
//
// The old rule accepts a page when the middle of the picture changes after a
// click (centreStart or centreKeep of 0.002 or more). The wider rule accepts a
// page when the share of a 64 by 64 grey thumbnail that changes is at least the
// threshold, after either click. The threshold is chosen on this same set, so
// the wider rule's score carries that small advantage; the report says so.
import fs from 'node:fs';

const arg = (name, fallback) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};

const rows = JSON.parse(fs.readFileSync('data/click-measure.json', 'utf8'));
const OLD = 0.002;
const oldAccepts = (row) => row.centreStart >= OLD || row.centreKeep >= OLD;
const anyAccepts = (row, threshold) => row.wholeStart >= threshold || row.wholeKeep >= threshold;

// Same five folds, grouped by page: pages sorted, index mod 5.
const pages = [...new Set(rows.map((row) => row.slug))].sort();
const foldOf = new Map(pages.map((page, index) => [page, index % 5]));

const score = (accepts) => {
  const folds = Array.from({ length: 5 }, () => ({ right: 0, wrong: 0 }));
  for (const row of rows) {
    const guess = accepts(row) ? 'gameplay' : 'menu';
    const fold = folds[foldOf.get(row.slug)];
    if (guess === row.label) fold.right += 1;
    else fold.wrong += 1;
  }
  const right = folds.reduce((sum, fold) => sum + fold.right, 0);
  const wrong = folds.reduce((sum, fold) => sum + fold.wrong, 0);
  return { folds, right, wrong, accuracy: right / (right + wrong) };
};

const gameplay = rows.filter((row) => row.label === 'gameplay').length;
const menu = rows.length - gameplay;
console.log(`measured pages ${rows.length} (gameplay ${gameplay}, menu ${menu}), folds 5 by page`);
console.log(
  `always accept: ${gameplay} right, ${menu} wrong, ${(gameplay / rows.length * 100).toFixed(1)}%`,
);
console.log(
  `always refuse: ${menu} right, ${gameplay} wrong, ${(menu / rows.length * 100).toFixed(1)}%`,
);

const old = score(oldAccepts);
const fmt = (s) =>
  `${s.right} right, ${s.wrong} wrong, ${(s.accuracy * 100).toFixed(1)}%  folds: ${s.folds
    .map((fold) => `${fold.right}/${fold.right + fold.wrong}`)
    .join(' ')}`;
console.log(`old rule (middle changes, 0.002): ${fmt(old)}`);

// The wider rule: scan a grid of thresholds on the same set and take the best.
let best = { threshold: 0, score: { accuracy: -1 } };
const curve = [];
for (let i = 1; i <= 30; i += 1) {
  const threshold = Number((i * 0.001).toFixed(3));
  const s = score((row) => anyAccepts(row, threshold));
  curve.push(`${threshold.toFixed(3)}:${(s.accuracy * 100).toFixed(1)}`);
  if (s.accuracy > best.score.accuracy) best = { threshold, score: s };
}
console.log(`threshold curve on the set: ${curve.join(' ')}`);
const chosen = arg('threshold', '');
const threshold = chosen ? Number(chosen) : best.threshold;
const wide = score((row) => anyAccepts(row, threshold));
console.log(`wider rule (whole picture changes, ${threshold}): ${fmt(wide)}`);
console.log(`gain over the old rule: ${((wide.accuracy - old.accuracy) * 100).toFixed(1)} points`);
console.log(`gain over always accept: ${((wide.accuracy - gameplay / rows.length) * 100).toFixed(1)} points`);

// What each rule would refuse wrongly: a gameplay page called a menu.
const lostByOld = rows.filter((row) => row.label === 'gameplay' && !oldAccepts(row)).length;
const lostByWide = rows.filter((row) => row.label === 'gameplay' && !anyAccepts(row, threshold)).length;
const keptMenusOld = rows.filter((row) => row.label === 'menu' && oldAccepts(row)).length;
const keptMenusWide = rows.filter((row) => row.label === 'menu' && anyAccepts(row, threshold)).length;
console.log(`gameplay pages wrongly refused: old ${lostByOld}, wider ${lostByWide}`);
console.log(`menu pages wrongly accepted: old ${keptMenusOld}, wider ${keptMenusWide}`);
