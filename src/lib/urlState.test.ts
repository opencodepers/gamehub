import { describe, expect, it } from 'vitest';
import { emptyFilters } from './filters';
import {
  describeListState,
  emptyListState,
  isDefaultListState,
  readListState,
  toFilters,
  writeListState,
} from './urlState';

const parse = (text: string) => new URLSearchParams(text);

describe('list state in the URL', () => {
  it('reads nothing from an empty query', () => {
    expect(readListState(parse(''))).toEqual(emptyListState);
    expect(isDefaultListState(readListState(parse('')))).toBe(true);
  });

  it('keeps the genre, the search words and the sort', () => {
    const state = readListState(parse('genre=Puzzle&q=tower&sort=az'));
    expect(state.genres).toEqual(['Puzzle']);
    expect(state.q).toBe('tower');
    expect(state.sort).toBe('az');
  });

  it('takes several genres, including a repeated key and a comma list', () => {
    const state = readListState(parse('genre=Puzzle&genre=Action%2C%20RPG'));
    expect(state.genres).toEqual(['Puzzle', 'Action', 'RPG']);
  });

  it('ignores a sort it does not know', () => {
    expect(readListState(parse('sort=sideways')).sort).toBe('newest');
  });

  it('writes a link that reads back the same', () => {
    const state = { genres: ['Board & Cards'], worksInTab: true, sort: 'played' as const, q: 'cards' };
    const query = writeListState(state);
    expect(query.startsWith('?')).toBe(true);
    expect(readListState(parse(query.slice(1)))).toEqual(state);
  });

  it('leaves the default state out of the link', () => {
    expect(writeListState(emptyListState)).toBe('');
  });

  it('maps onto the grid filters', () => {
    expect(toFilters(emptyListState)).toEqual(emptyFilters);
    expect(toFilters({ genres: ['RPG'], worksInTab: true, sort: 'az', q: 'x' })).toEqual({
      genres: ['RPG'],
      worksInTab: true,
      sort: 'az',
    });
  });

  it('summarises what the link holds', () => {
    expect(describeListState({ genres: ['Puzzle'], worksInTab: false, sort: 'newest', q: 'tower' })).toBe(
      'Puzzle · “tower”',
    );
    expect(describeListState(emptyListState)).toBe('');
  });
});
