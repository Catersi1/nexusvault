import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph } from '../GraphService';
import { buildLevel2Items, readReviewMarks, setReviewMark } from './level2Review';

function doc(id: string, text: string, extra: Partial<DocumentData> = {}): DocumentData {
  return {
    id,
    title: id,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'text/plain',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: [{ name: 'Elena Vargas', type: 'Person' }, { name: 'John Smith', type: 'Person' }],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
    ...extra,
  };
}

describe('level-2 review', () => {
  it('keeps the exact sentence and does not attach another person\'s sentence', () => {
    const letter = doc('letter', 'President Elena Vargas signed the minutes. John Smith left the room.');
    const serialized = buildGraph([letter], [], null);
    const elena = buildLevel2Items([letter], serialized, 'Elena Vargas');
    const mentions = elena.filter((item) => item.kind === 'mention').map((item) => item.body);
    expect(mentions).toEqual(['President Elena Vargas signed the minutes.']);
    expect(mentions.join(' ')).not.toContain('John Smith');

    const john = buildLevel2Items([letter], serialized, 'John Smith');
    expect(john.filter((item) => item.kind === 'mention').map((item) => item.body)).toEqual(['John Smith left the room.']);
    expect(john.some((item) => item.body.includes('President'))).toBe(false);
  });

  it('does not glue a title on its own line to the next sentence', () => {
    const letter = doc('letter', 'Author: Elena Vargas\nJohn Smith left the room.');
    const mentions = buildLevel2Items([letter], null, 'Elena Vargas')
      .filter((item) => item.kind === 'mention')
      .map((item) => item.body);
    expect(mentions).toEqual(['Author: Elena Vargas']);
  });

  it('does not treat a shorter name inside a longer word as a mention', () => {
    const note = doc('note', 'The Anniversary party included cake.', {
      entities: [{ name: 'Ann', type: 'Person' }],
    });
    const items = buildLevel2Items([note], null, 'Ann');
    expect(items.filter((item) => item.kind === 'mention')).toEqual([]);
  });

  it('lists the co-occurrence sentence, the title, and a timeline row that names the person', () => {
    const letter = doc('letter', 'President Elena Vargas met John Smith in the hallway.', {
      timeline: [
        { id: 't1', date: '2024-03-12', event: 'Elena Vargas signed the minutes' },
        { id: 't2', date: '2024-03-13', event: 'The office closed' },
      ],
    });
    const serialized = buildGraph([letter], [], null);
    const items = buildLevel2Items([letter], serialized, 'Elena Vargas');
    const link = items.find((item) => item.kind === 'link');
    expect(link?.body).toContain('President Elena Vargas met John Smith in the hallway.');
    expect(link?.heading).toContain('rule');
    const title = items.find((item) => item.kind === 'title');
    expect(title?.heading).toContain('President');
    expect(title?.body).toContain('President Elena Vargas');
    expect(items.filter((item) => item.kind === 'timeline').map((item) => item.body)).toEqual([
      'Elena Vargas signed the minutes',
    ]);
  });

  it('stores reviewed and flagged marks, and clears one', () => {
    const marked = setReviewMark(null, 'Elena Vargas', 'mention:letter:0', 'reviewed');
    const flagged = setReviewMark(marked, 'Elena Vargas', 'title:president', 'flagged');
    expect(readReviewMarks(flagged, 'Elena Vargas')).toEqual({
      'mention:letter:0': 'reviewed',
      'title:president': 'flagged',
    });
    const cleared = setReviewMark(flagged, 'Elena Vargas', 'mention:letter:0', null);
    expect(readReviewMarks(cleared, 'Elena Vargas')).toEqual({ 'title:president': 'flagged' });
  });
});
