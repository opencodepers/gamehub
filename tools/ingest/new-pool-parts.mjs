// Split the verified new pool into writing batches of 25.
// Usage: node tools/ingest/new-pool-parts.mjs [--size=25]
// Writes tools/ingest/out/pool-new-batch-<n>.json. readme is trimmed to the first
// 900 characters of prose, which is where a blurb and the controls live.
import fs from 'node:fs';

const SIZE = Number((process.argv.find((a) => a.startsWith('--size=')) ?? '--size=25').split('=')[1]);
const pool = JSON.parse(fs.readFileSync('tools/ingest/out/pool-new.json', 'utf8'));

let n = 0;
let made = 0;
while (n < pool.length) {
  const slice = pool.slice(n, n + SIZE).map((row) => ({
    slug: row.slug,
    title: row.title,
    licence: row.licence,
    repo: row.repo,
    playUrl: row.homepage,
    repoDescription: row.description,
    pageTitle: row.pageTitle,
    metaDesc: row.metaDesc,
    readme: row.readme,
  }));
  const file = `tools/ingest/out/pool-new-batch-${made + 1}.json`;
  fs.writeFileSync(file, `${JSON.stringify(slice, null, 1)}\n`);
  console.log(file, slice.length, slice[0]?.slug ?? '-');
  n += SIZE;
  made += 1;
}
console.log('batches', made, 'from', pool.length);
