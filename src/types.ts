export type Players = 'single' | 'multi' | 'both';

export interface Game {
  slug: string;
  title: string;
  pitch: string;
  description: string;
  genre: string;
  tags: string[];
  repo: string;
  licence: string;
  playUrl: string;
  embed: boolean;
  thumbnail: string;
  year: number;
  players: Players;
  /** ISO date this entry was added to the catalogue. */
  added: string;
}
