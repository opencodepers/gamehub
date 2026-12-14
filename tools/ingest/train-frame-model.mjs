// Train a small classifier that tells a gameplay picture from a menu, and
// measure it honestly.
//
//   node tools/ingest/train-frame-model.mjs            # report only
//   node tools/ingest/train-frame-model.mjs --write    # write the weights
//
// The model is logistic regression on the 324 numbers from frame-features.mjs.
// The split is five-fold, grouped by page, so pictures of the same game never
// sit on both sides. Nothing here needs a GPU.
import fs from 'node:fs';
import { featuresOf, FEATURE_SIZE } from './frame-features.mjs';

const LABELS = 'data/frame-labels.json';
const MODEL = 'tools/ingest/out/frame-model.json';

const labels = JSON.parse(fs.readFileSync(LABELS, 'utf8')).filter((entry) =>
  fs.existsSync(entry.frame),
);

const rows = [];
for (const entry of labels) {
  rows.push({ ...entry, x: await featuresOf(entry.frame) });
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** Centre and scale every column, so gradient descent behaves. */
function standardise(rows) {
  const mean = new Float64Array(FEATURE_SIZE);
  const sd = new Float64Array(FEATURE_SIZE);
  for (const row of rows) for (let i = 0; i < FEATURE_SIZE; i += 1) mean[i] += row.x[i] / rows.length;
  for (const row of rows) {
    for (let i = 0; i < FEATURE_SIZE; i += 1) sd[i] += (row.x[i] - mean[i]) ** 2 / rows.length;
  }
  for (let i = 0; i < FEATURE_SIZE; i += 1) sd[i] = Math.sqrt(sd[i]) || 1;
  return { mean, sd };
}

const applyScale = (row, scale) =>
  row.x.map((value, i) => (value - scale.mean[i]) / scale.sd[i]);

function train(samples, { epochs = 300, rate = 0.5, l2 = 0.02 } = {}) {
  const scale = standardise(samples);
  const xs = samples.map((sample) => applyScale(sample, scale));
  const w = new Float64Array(FEATURE_SIZE);
  let b = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const grad = new Float64Array(FEATURE_SIZE);
    let gradB = 0;
    for (let s = 0; s < samples.length; s += 1) {
      const y = samples[s].label === 'gameplay' ? 1 : 0;
      let z = b;
      for (let i = 0; i < FEATURE_SIZE; i += 1) z += w[i] * xs[s][i];
      const error = sigmoid(z) - y;
      for (let i = 0; i < FEATURE_SIZE; i += 1) grad[i] += error * xs[s][i];
      gradB += error;
    }
    const n = samples.length;
    for (let i = 0; i < FEATURE_SIZE; i += 1) w[i] -= rate * (grad[i] / n + l2 * w[i]);
    b -= rate * (gradB / n);
  }
  return { w: Array.from(w), b, scale };
}

const predict = (model, x) => {
  let z = model.b;
  for (let i = 0; i < FEATURE_SIZE; i += 1) z += model.w[i] * ((x[i] - model.scale.mean[i]) / model.scale.sd[i]);
  return sigmoid(z);
};

// Five folds, grouped by page.
const pages = [...new Set(rows.map((row) => row.page || row.slug))].sort();
const folds = Array.from({ length: 5 }, () => []);
pages.forEach((page, index) => folds[index % 5].push(page));

let right = 0;
let wrong = 0;
const misses = [];
for (let fold = 0; fold < 5; fold += 1) {
  const held = new Set(folds[fold]);
  const trainRows = rows.filter((row) => !held.has(row.page || row.slug));
  const testRows = rows.filter((row) => held.has(row.page || row.slug));
  if (!trainRows.length || !testRows.length) continue;
  const model = train(trainRows);
  for (const row of testRows) {
    const guess = predict(model, row.x) >= 0.5 ? 'gameplay' : 'menu';
    if (guess === row.label) right += 1;
    else {
      wrong += 1;
      misses.push(`${row.slug}: said ${guess}, is ${row.label}`);
    }
  }
}

const total = right + wrong;
const accuracy = total ? right / total : 0;
const gameplay = rows.filter((row) => row.label === 'gameplay').length;

// A second, simpler learner for the same vectors: five nearest neighbours on
// standardised features. With a hundred pictures this often beats a linear fit.
function knnAccuracy() {
  let ok = 0;
  let bad = 0;
  for (let fold = 0; fold < 5; fold += 1) {
    const held = new Set(folds[fold]);
    const trainRows = rows.filter((row) => !held.has(row.page || row.slug));
    const testRows = rows.filter((row) => held.has(row.page || row.slug));
    if (!trainRows.length || !testRows.length) continue;
    const scale = standardise(trainRows);
    const trainX = trainRows.map((row) => applyScale(row, scale));
    for (const row of testRows) {
      const x = applyScale(row, scale);
      const near = trainX
        .map((other, index) => ({
          label: trainRows[index].label,
          d: other.reduce((sum, value, i) => sum + (value - x[i]) ** 2, 0),
        }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 5);
      const votes = near.filter((item) => item.label === 'gameplay').length;
      const guess = votes >= 3 ? 'gameplay' : 'menu';
      if (guess === row.label) ok += 1;
      else bad += 1;
    }
  }
  return { ok, bad, accuracy: ok / Math.max(1, ok + bad) };
}

const knn = knnAccuracy();

// The rule the picker uses today, on the same pictures: a single frame score
// of 0.5 or more is called gameplay.
const { score: oldScore } = await import('./frame-score.mjs');
const { metrics: oldMetrics } = await import('./frame-score.mjs');
const sharp = (await import('sharp')).default;
let oldRight = 0;
for (const row of rows) {
  const { data } = await sharp(row.frame)
    .resize(192, 108, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const guess = oldScore(oldMetrics(data, null)) >= 0.5 ? 'gameplay' : 'menu';
  if (guess === row.label) oldRight += 1;
}
const oldAccuracy = oldRight / rows.length;

console.log(`pictures ${rows.length} (gameplay ${gameplay}, menu ${rows.length - gameplay})`);
console.log(`pages ${pages.length}, folds 5`);
console.log(`logistic regression: ${right} right, ${wrong} wrong, accuracy ${(accuracy * 100).toFixed(1)}%`);
console.log(`five nearest neighbours: ${knn.ok} right, ${knn.bad} wrong, accuracy ${(knn.accuracy * 100).toFixed(1)}%`);
console.log(`old rule (score >= 0.5): ${oldRight} right, ${rows.length - oldRight} wrong, accuracy ${(oldAccuracy * 100).toFixed(1)}%`);
console.log(`always saying the common label: ${(Math.max(gameplay, rows.length - gameplay) / rows.length * 100).toFixed(1)}%`);
for (const miss of misses) console.log(`  miss ${miss}`);

if (process.argv.includes('--write')) {
  // The five nearest neighbours win on this set, so that is what is written.
  const scale = standardise(rows);
  fs.writeFileSync(
    MODEL,
    `${JSON.stringify(
      {
        kind: 'knn5',
        trained: new Date().toISOString(),
        pictures: rows.length,
        accuracy: knn.accuracy,
        oldRuleAccuracy: oldAccuracy,
        mean: Array.from(scale.mean),
        sd: Array.from(scale.sd),
        rows: rows.map((row) => ({ label: row.label, x: row.x })),
      },
      null,
      1,
    )}\n`,
  );
  console.log(`wrote ${MODEL}`);
}
