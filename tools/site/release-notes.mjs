// Write release-notes.md from the top section of CHANGELOG.md.
// The release workflow runs this on a v* tag; the tag name picks the section.
import fs from 'node:fs';

const version = (process.env.GITHUB_REF_NAME ?? process.env.VERSION ?? '').replace(/^v/, '');
if (!version) {
  console.error('set GITHUB_REF_NAME or VERSION to a tag such as v1.0.0');
  process.exit(1);
}

const text = fs.readFileSync('CHANGELOG.md', 'utf8');
const start = text.indexOf(`## [${version}]`);
if (start < 0) {
  console.error(`no section for ${version} in CHANGELOG.md`);
  process.exit(1);
}

const rest = text.slice(start);
const end = rest.slice(1).search(/\n## \[/);
const notes = (end < 0 ? rest : rest.slice(0, end + 1)).trim();
fs.writeFileSync('release-notes.md', `${notes}\n`);
console.log(`release notes: ${notes.split('\n').length} lines for ${version}`);
