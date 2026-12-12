// Regenerate CREDITS.md from data/games.json.
// Usage: node tools/ingest/credits.mjs
import fs from 'node:fs';

const games = JSON.parse(fs.readFileSync('data/games.json', 'utf8'));
const rows = [...games]
  .sort((a, b) => a.title.localeCompare(b.title))
  .map((game) => {
    const repo = game.repo.replace('https://github.com/', '');
    return `| ${game.title.replace(/\|/g, '\\|')} | ${game.licence} | [${repo}](${game.repo}) |`;
  });

const head = `# Credits

GameHub is a catalogue. Every game here was made by other people and stays under its own licence.
The table lists each game with the licence recorded in \`data/games.json\` and the source repository.
Screenshots in \`public/shots/\` were taken from the running web builds and belong to their projects.

Games: ${games.length}.

| Game | Licence | Source |
| --- | --- | --- |
`;

fs.writeFileSync('CREDITS.md', `${head}${rows.join('\n')}\n`);
console.log(`credits: ${games.length} games`);
