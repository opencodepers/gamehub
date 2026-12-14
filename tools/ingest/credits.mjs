// Regenerate CREDITS.md from data/games.json.
// Usage: node tools/ingest/credits.mjs
import fs from 'node:fs';

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const rows = [...games]
  .sort((a, b) => a.title.localeCompare(b.title))
  .map((game) => {
    // A GitHub source is named owner/repo; an itch.io source is named by its
    // author, because the page belongs to that person and itch.io hosts it.
    const itch = /^https:\/\/([a-z0-9-]+)\.itch\.io\//.exec(game.repo);
    const label = itch
      ? `${game.author ?? itch[1]} on itch.io`
      : game.repo.replace('https://github.com/', '');
    return `| ${game.title.replace(/\|/g, '\\|')} | ${game.licence} | [${label}](${game.repo}) |`;
  });

const head = `# Credits

GameHub is a catalogue. Every game here was made by other people and stays under its own licence.
The table lists each game with the licence recorded in \`data/games.json\` and its source.
A game from itch.io is credited to the author named on its page, and itch.io hosts it and serves the build.
Screenshots in \`public/shots/\` were taken from the running web builds and belong to their projects.

Games: ${games.length}.

| Game | Licence | Source |
| --- | --- | --- |
`;

fs.writeFileSync('CREDITS.md', `${head}${rows.join('\n')}\n`);
console.log(`credits: ${games.length} games`);
