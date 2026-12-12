/**
 * Remembers how far down a page the reader was, so coming back from a game
 * lands on the same row of cards instead of the top. One key per chat session.
 */
const KEY = 'gamehub.scroll.v1';

type Marks = Record<string, number>;

function read(): Marks {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const marks: Marks = {};
    for (const [path, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) marks[path] = value;
    }
    return marks;
  } catch {
    return {};
  }
}

function write(marks: Marks): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(marks));
  } catch {
    // Private mode: the app still works, it just forgets the position.
  }
}

export function rememberScroll(path: string, y: number): void {
  if (!path) return;
  const marks = read();
  marks[path] = Math.round(y);
  write(marks);
}

export function savedScroll(path: string): number | null {
  const marks = read();
  return path in marks ? marks[path] : null;
}
