// Read the licence a repository states, without the GitHub API.
// Tries package.json first, then the usual licence file names.
const UA = 'gamehub-catalogue/1.0 (+https://opencodepers.github.io/gamehub/)';

export const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'Zlib',
  'Unlicense', 'CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0',
  'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only', 'GPL-3.0-or-later',
  'LGPL-2.1-only', 'LGPL-2.1-or-later', 'LGPL-3.0-only', 'LGPL-3.0-or-later',
  'AGPL-3.0-only', 'AGPL-3.0-or-later',
]);

export async function get(url, timeout = 15000) {
  return fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeout) });
}

/** Map a licence file body or a short SPDX id to the catalogue's allow-list. */
export function licenceFromText(text) {
  if (!text) return null;
  const t = text.replace(/\s+/g, ' ').slice(0, 4000);
  const lower = t.toLowerCase();
  if (/mit license|permission is hereby granted, free of charge/i.test(t)) return 'MIT';
  if (/apache license,?\s*version 2\.0/i.test(t)) return 'Apache-2.0';
  if (/mozilla public license,?\s*version 2\.0/i.test(t)) return 'MPL-2.0';
  if (/gnu affero general public license/i.test(t)) return /version 3/i.test(t) ? 'AGPL-3.0-only' : null;
  if (/gnu lesser general public license/i.test(t)) return /version 3/i.test(t) ? 'LGPL-3.0-only' : null;
  if (/gnu general public license/i.test(t)) {
    if (/version 3/i.test(t)) return 'GPL-3.0-only';
    if (/version 2/i.test(t)) return 'GPL-2.0-only';
    return null;
  }
  if (/this is free and unencumbered software released into the public domain/i.test(t)) return 'Unlicense';
  if (/cc0 1\.0 universal|creative commons zero/i.test(t)) return 'CC0-1.0';
  if (/attribution 4\.0 international|cc by 4\.0/i.test(t)) return 'CC-BY-4.0';
  if (/isc license/i.test(t)) return 'ISC';
  if (/zlib license|altered source versions must be plainly marked/i.test(t)) return 'Zlib';
  if (/redistribution and use in source and binary forms/i.test(t)) {
    if (/neither the name|names of its contributors/i.test(t)) return 'BSD-3-Clause';
    return 'BSD-2-Clause';
  }
  return null;
}

export function licenceFromId(id) {
  const clean = String(id ?? '').replace(/^\(|\)$/g, '').split(' OR ')[0].split(' AND ')[0].trim();
  return ALLOWED.has(clean) ? clean : null;
}

/** The licence the repo itself states, or null. */
export async function repoLicence(fullName) {
  const base = `https://raw.githubusercontent.com/${fullName}/HEAD/`;
  try {
    const pkg = await get(`${base}package.json`, 12000);
    if (pkg.ok) {
      const text = await pkg.text();
      const m = text.match(/"license"\s*:\s*"([^"]+)"/);
      const id = m ? licenceFromId(m[1]) : null;
      if (id) return id;
    }
  } catch {
    // no package.json: fall through to the licence files
  }
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'LICENCE']) {
    try {
      const res = await get(`${base}${name}`, 12000);
      if (!res.ok) continue;
      const id = licenceFromText(await res.text());
      if (id) return id;
    } catch {
      // try the next name
    }
  }
  return null;
}
