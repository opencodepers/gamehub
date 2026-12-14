// Score one picture with the trained model, if there is one.
//
// The model is five nearest neighbours over the descriptors from
// frame-features.mjs. Its cross-validated accuracy is written beside it, so a
// reader can see whether it earned its place. It is recorded in the capture
// file for every frame; it does not change the pick unless the accuracy beats
// the old rule and the common-label baseline.
import fs from 'node:fs';

const MODEL = 'tools/ingest/out/frame-model.json';

let cached = null;
export function loadModel() {
  if (cached !== null) return cached;
  try {
    cached = JSON.parse(fs.readFileSync(MODEL, 'utf8'));
  } catch {
    cached = false;
  }
  return cached;
}

/** The share of the five nearest labelled pictures that are gameplay. */
export function modelScore(vector) {
  const model = loadModel();
  if (!model || !model.rows?.length) return null;
  const scaled = vector.map((value, i) => (value - model.mean[i]) / (model.sd[i] || 1));
  const near = model.rows
    .map((row) => {
      let d = 0;
      for (let i = 0; i < scaled.length; i += 1) {
        const other = (row.x[i] - model.mean[i]) / (model.sd[i] || 1);
        d += (other - scaled[i]) ** 2;
      }
      return { label: row.label, d };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  return near.filter((item) => item.label === 'gameplay').length / 5;
}

export function modelInfo() {
  const model = loadModel();
  if (!model) return null;
  return { pictures: model.pictures, accuracy: model.accuracy, oldRuleAccuracy: model.oldRuleAccuracy };
}
