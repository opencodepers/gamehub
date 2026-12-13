import type { Game } from '../types';

const MARKS = /[\u0300-\u036f]/g;

/** Lowercase, strip accents and punctuation, collapse spacing. */
export function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(MARKS, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function words(value: string): string[] {
  return normalise(value).split(' ').filter(Boolean);
}

/** "OpenTTD" -> "ottd", "Cataclysm: Dark Days Ahead" -> "cdda". */
export function acronym(value: string): string {
  const parts = value.split(/[\s\-_:,.]+/).filter(Boolean);
  let out = '';
  for (const part of parts) {
    const segments = part.match(/[A-Z]{2,}|[A-Z]?[a-z0-9]+/g) ?? [part];
    for (const segment of segments) {
      out += /^[A-Z]{2,}$/.test(segment) ? segment.toLowerCase() : segment[0].toLowerCase();
    }
  }
  return out;
}

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, curr[j]);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function isSubsequence(needle: string, haystack: string): boolean {
  let at = 0;
  for (const char of haystack) {
    if (char === needle[at]) at += 1;
    if (at === needle.length) return true;
  }
  return needle.length === 0;
}

interface Field {
  words: string[];
  initials: string;
  weight: number;
}

/** 0 means no match; 1 is an exact word match. */
export function scoreToken(field: Field, token: string): number {
  const joined = field.words.join(' ');
  if (!joined) return 0;
  if (joined === token) return 1;

  let best = 0;
  for (const word of field.words) {
    if (word === token) return 1;
    if (word.startsWith(token)) best = Math.max(best, 0.9);
    else if (word.includes(token)) best = Math.max(best, 0.78);
  }
  if (best > 0) return best;

  if (field.initials && field.initials.includes(token)) best = Math.max(best, 0.86);

  const max = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;
  if (max > 0) {
    for (const word of field.words) {
      if (word.length < 3) continue;
      const d = distance(word, token, max);
      if (d <= max) best = Math.max(best, 0.72 - 0.08 * d);
    }
  }
  if (best > 0) return best;
  // A phrase that runs over two words, such as "transport empire".
  if (token.length >= 4 && joined.includes(token)) return 0.6;
  // A loose last chance, but only inside one word of about the same length.
  // Matching across a whole pitch made short queries return most of the list.
  if (token.length >= 3) {
    for (const word of field.words) {
      if (word.length > token.length + 2) continue;
      if (isSubsequence(token, word)) return 0.4;
    }
  }
  return 0;
}

function fields(game: Game): Field[] {
  return [
    { words: words(game.title), initials: acronym(game.title), weight: 1 },
    { words: game.tags.flatMap(words), initials: game.tags.map(acronym).join(''), weight: 0.9 },
    { words: words(game.genre), initials: acronym(game.genre), weight: 0.85 },
    { words: words(game.pitch), initials: '', weight: 0.55 },
  ];
}

/** Score one game against a query. 0 means it does not match. */
export function scoreGame(game: Game, query: string): number {
  const normalised = normalise(query);
  if (!normalised) return 0;
  const tokens = normalised.split(' ');
  const parts = fields(game);
  // Two or more words can be one phrase in a title, a tag or a pitch.
  if (tokens.length > 1) {
    let phrase = 0;
    for (const part of parts) {
      const joinedPhrase = part.words.join(' ');
      if (joinedPhrase.includes(normalised)) phrase = Math.max(phrase, 0.95 * part.weight);
    }
    if (phrase > 0) return phrase;
  }
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const part of parts) best = Math.max(best, scoreToken(part, token) * part.weight);
    if (best <= 0) return 0;
    total += best;
  }
  let score = total / tokens.length;

  const compactTitle = words(game.title).join('');
  const compactQuery = tokens.join('');
  if (compactQuery.length >= 3 && compactTitle.includes(compactQuery)) score += 0.35;
  if (compactQuery.length >= 3 && acronym(game.title) === compactQuery) score += 0.4;
  if (words(game.title)[0]?.startsWith(compactQuery)) score += 0.15;
  return score;
}

export interface SearchHit {
  game: Game;
  score: number;
}

/** Rank games for a query. An empty query returns no hits. */
export function searchGames(games: Game[], query: string): SearchHit[] {
  if (!normalise(query)) return [];
  return games
    .map((game) => ({ game, score: scoreGame(game, query) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.game.title.localeCompare(b.game.title));
}
