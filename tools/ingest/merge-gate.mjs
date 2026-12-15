// Merge the gate answers from a second working copy of the cache back into
// this one, so the gate can run beside the browser pass without writing the
// same cache file.
//
// Usage: node tools/ingest/merge-gate.mjs [copyDir=/tmp/gate123]
import fs from 'node:fs';
import path from 'node:path';

const OUT = 'tools/ingest/out';
const copyDir = process.argv[2] || '/tmp/gate123';
const copyOut = path.join(copyDir, 'tools/ingest/out');
const main = JSON.parse(fs.readFileSync(`${OUT}/bulk-cache.json`, 'utf8'));
const copy = JSON.parse(fs.readFileSync(path.join(copyOut, 'bulk-cache.json'), 'utf8'));
const FIELDS = ['gate', 'demo', 'links', 'build', 'hangs', 'licence', 'description', 'playHint', 'homepage', 'createdAt', 'pushedAt', 'stars', 'topics', 'name', 'owner'];
let rowsAdded = 0;
let gates = 0;
for (const [key, row] of Object.entries(copy.repos)) {
  const target = main.repos[key];
  if (!target) {
    main.repos[key] = row;
    rowsAdded += 1;
    continue;
  }
  let changed = false;
  if (row.gate && JSON.stringify(row.gate) !== JSON.stringify(target.gate)) {
    // A pass is never taken back by an older reject.
    if (!(target.gate?.status === 'pass' && row.gate?.status !== 'pass')) {
      target.gate = row.gate;
      gates += 1;
      changed = true;
    }
  }
  for (const field of FIELDS) {
    if (field === 'gate') continue;
    if (row[field] !== undefined && JSON.stringify(row[field]) !== JSON.stringify(target[field])) {
      target[field] = row[field];
      changed = true;
    }
  }
  if (changed) gates += 0;
}
const progressFile = path.join(OUT, 'gate-progress.json');
const progress = JSON.parse(fs.readFileSync(progressFile, 'utf8'));
const copyProgress = JSON.parse(fs.readFileSync(path.join(copyOut, 'gate-progress.json'), 'utf8'));
let rows = 0;
for (const [repo, row] of Object.entries(copyProgress.rows ?? {})) {
  if (!progress.rows[repo]) {
    progress.rows[repo] = row;
    rows += 1;
  }
}
progress.batches = copyProgress.batches ?? progress.batches;
progress.updated = new Date().toISOString();
main.updated = new Date().toISOString();
fs.writeFileSync(`${OUT}/bulk-cache.json`, `${JSON.stringify(main, null, 1)}\n`);
fs.writeFileSync(progressFile, `${JSON.stringify(progress, null, 1)}\n`);
console.log(`merge-gate: ${gates} gate answers updated, ${rowsAdded} rows added, ${rows} progress rows merged`);
