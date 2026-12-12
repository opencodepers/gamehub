// Fill in the licence for js13k candidates the org listing did not report.
// Reads the raw licence file from GitHub (no API quota) and matches the text.
// Rewrites out/candidates-js13k.json and merges into out/candidates-jam.json.
import fs from 'node:fs';

const OUT = 'tools/ingest/out';
const FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING', 'README.md'];
const NAMES = ['MIT', 'ISC', 'Apache-2.0', 'GPL-3.0-only', 'GPL-2.0-only', 'AGPL-3.0-only', 'MPL-2.0', 'Unlicense', 'CC0-1.0', 'BSD-3-Clause', 'BSD-2-Clause'];

function detect(text) {
  const t = text.replace(/\s+/g, ' ');
  if (/Mozilla Public License/i.test(t)) return 'MPL-2.0';
  if (/GNU AFFERO GENERAL PUBLIC LICENSE/i.test(t)) return 'AGPL-3.0-only';
  if (/GNU GENERAL PUBLIC LICENSE/i.test(t)) return /Version 3/i.test(t) ? 'GPL-3.0-only' : 'GPL-2.0-only';
  if (/Apache License/i.test(t) && /Version 2\.0/i.test(t)) return 'Apache-2.0';
  if (/Permission to use, copy, modify, and(\/or)? distribute this software/i.test(t)) return 'ISC';
  if (/Permission is hereby granted, free of charge/i.test(t)) return 'MIT';
  if (/Redistribution and use in source and binary forms/i.test(t)) {
    return /Neither the name|may be used to endorse/i.test(t) ? 'BSD-3-Clause' : 'BSD-2-Clause';
  }
  if (/free and unencumbered software released into the public domain/i.test(t)) return 'Unlicense';
  if (/CC0 1\.0|Creative Commons Zero/i.test(t)) return 'CC0-1.0';
  if (/\bMIT\b/.test(t) && /licen[cs]e/i.test(t)) return 'MIT';
  return '';
}

async function licenceFor(slug) {
  for (const name of FILES) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/js13kGames/${slug}/HEAD/${name}`, {
        headers: { 'user-agent': 'gamehub-ingest/1.0' },
      });
      if (!res.ok) continue;
      const text = (await res.text()).slice(0, 8000);
      if (name === 'README.md') {
        // Only trust a README that names a licence outright.
        const m = text.match(/(MIT|ISC|Apache-2\.0|GPL-3\.0|GPL-2\.0|MPL-2\.0|Unlicense|CC0|BSD-3-Clause)[\s-]*licen[cs]e/i);
        return m ? detect(text) || m[1].replace('GPL-3.0', 'GPL-3.0-only').replace('GPL-2.0', 'GPL-2.0-only') : '';
      }
      const found = detect(text);
      if (found) return found;
    } catch {
      // network hiccup: try the next file name
    }
  }
  return '';
}

const file = `${OUT}/candidates-js13k.json`;
const list = JSON.parse(fs.readFileSync(file, 'utf8'));
const missing = list.filter((c) => !NAMES.includes(c.licence));
console.log('need a licence:', missing.length);

let cursor = 0;
let filled = 0;
async function worker() {
  while (cursor < missing.length) {
    const item = missing[cursor];
    cursor += 1;
    const licence = await licenceFor(item.slug);
    if (licence) {
      item.licence = licence;
      item.licenceNote = 'read from the repo licence file';
      filled += 1;
    }
    if (cursor % 20 === 0) console.log('checked', cursor, 'filled', filled);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

fs.writeFileSync(file, `${JSON.stringify(list, null, 1)}\n`);
const known = list.filter((c) => NAMES.includes(c.licence)).length;
console.log('filled', filled, 'with a licence now', known, 'of', list.length);

const jamFile = `${OUT}/candidates-jam.json`;
const jam = JSON.parse(fs.readFileSync(jamFile, 'utf8'));
const byslug = new Map(jam.map((c) => [c.slug, c]));
for (const item of list) byslug.set(item.slug, { ...byslug.get(item.slug), ...item });
fs.writeFileSync(jamFile, `${JSON.stringify([...byslug.values()], null, 1)}\n`);
