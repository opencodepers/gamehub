/**
 * Whether a game's page allows another site to frame it. The answer comes from
 * one build-time pass over the catalogue: X-Frame-Options and the CSP
 * frame-ancestors value, read from the live page.
 *
 * The table is about 40 KB, so it is loaded only on a game page. The home page
 * and the grid never pay for it.
 */
export type FrameStatus = 'allowed' | 'blocked' | 'unknown';

let cache: Record<string, FrameStatus> | null = null;

export async function loadFrames(): Promise<Record<string, FrameStatus>> {
  if (!cache) {
    const module = await import('../../data/frames.json');
    cache = module.default as Record<string, FrameStatus>;
  }
  return cache;
}

export function statusOf(table: Record<string, FrameStatus>, slug: string): FrameStatus {
  return table[slug] ?? 'unknown';
}

/** The site a game opens on, without "www." and without a path. */
export function siteName(playUrl: string): string {
  try {
    return new URL(playUrl).hostname.replace(/^www\./, '');
  } catch {
    return playUrl.replace(/^https?:\/\//, '').split('/')[0];
  }
}
