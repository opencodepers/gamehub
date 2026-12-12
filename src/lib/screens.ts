import screens from '../../data/screens.json';

export type ScreenStatus = 'ok' | 'recaptured' | 'menu';

type Row = { slug: string; status: string; reason: string };

const bySlug = new Map((screens as Row[]).map((row) => [row.slug, row]));

/**
 * How the card for this game should look. `ok` and `recaptured` have a shot
 * that shows the play field. `menu` means the best shot is still a menu, so
 * the card shows the designed fallback tile instead of a misleading picture.
 */
export function screenStatus(slug: string): ScreenStatus {
  const row = bySlug.get(slug);
  if (!row) return 'menu';
  return row.status === 'ok' || row.status === 'recaptured' ? row.status : 'menu';
}

export function screenReason(slug: string): string {
  return bySlug.get(slug)?.reason ?? 'no screenshot review yet';
}
