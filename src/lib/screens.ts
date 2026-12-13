import screens from '../../data/screens.json';

export type ScreenStatus = 'ok' | 'recaptured' | 'placeholder' | 'menu';

const SHOWN = new Set<ScreenStatus>(['ok', 'recaptured', 'placeholder']);

type Row = { slug: string; status: string; reason: string };

const bySlug = new Map((screens as Row[]).map((row) => [row.slug, row]));

/**
 * How the card for this game should look. `ok` and `recaptured` have a shot
 * that shows the play field, and `placeholder` has a drawn card with the game's
 * initials. `menu` means the best shot is still a menu, so the card shows the
 * designed fallback tile instead of a misleading picture.
 */
export function screenStatus(slug: string): ScreenStatus {
  const row = bySlug.get(slug);
  if (!row) return 'menu';
  return SHOWN.has(row.status as ScreenStatus) ? (row.status as ScreenStatus) : 'menu';
}

export function screenReason(slug: string): string {
  return bySlug.get(slug)?.reason ?? 'no screenshot review yet';
}

/**
 * The four reasons the capture pass can give up for, plus the catch-all for a
 * game that loads and plays but never leaves its title or menu screen. Every
 * `menu` row must fall into one of them, so the About page can count them.
 */
export const MENU_BUCKETS = [
  'stays on a menu',
  'loads forever',
  'blocked by a consent wall',
  'no canvas',
  'only a link out',
  'no usable frame',
] as const;

export type MenuBucket = (typeof MENU_BUCKETS)[number];

const SHORT: MenuBucket[] = [
  'stays on a menu',
  'loads forever',
  'blocked by a consent wall',
  'no canvas',
  'only a link out',
  'no usable frame',
];

/** Fold any reviewed reason, short or hand-written, into one bucket. */
export function menuBucket(reason: string): MenuBucket {
  const text = reason.toLowerCase();
  for (const bucket of SHORT) if (text === bucket) return bucket;
  if (/(loads? forever|never (loads?|answers)|timed? out|error page|failed to load)/.test(text)) {
    return 'loads forever';
  }
  if (/(consent|cookie|gdpr|sign-?up|age gate)/.test(text)) return 'blocked by a consent wall';
  if (/(no usable frame|placeholder|no frame)/.test(text)) return 'no usable frame';
  if (/(no canvas|empty canvas|no board|nothing painted)/.test(text)) return 'no canvas';
  if (/(link out|store page|repository|itch\.io listing|download page)/.test(text)) return 'only a link out';
  return 'stays on a menu';
}

export type ScreenStats = {
  total: number;
  real: number;
  fallback: number;
  buckets: { bucket: MenuBucket; count: number }[];
};

/** Counts for the About page: how many cards show a real picture, and why not. */
export function screenStats(): ScreenStats {
  const rows = screens as Row[];
  const counts = new Map<MenuBucket, number>();
  let real = 0;
  let fallback = 0;
  for (const row of rows) {
    if (row.status === 'ok' || row.status === 'recaptured') {
      real += 1;
    } else {
      fallback += 1;
      const bucket = menuBucket(row.reason);
      counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    }
  }
  const buckets = [...counts.entries()]
    .map(([bucket, count]) => ({ bucket, count }))
    .sort((a, b) => b.count - a.count);
  return { total: rows.length, real, fallback, buckets };
}
