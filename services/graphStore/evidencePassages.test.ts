import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { evidencePassages, excerptAround } from './evidencePassages';

function doc(id: string, text: string): DocumentData {
  return {
    id,
    title: id,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: true,
    aiContext: '',
    manualContext: '',
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: [],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('evidencePassages', () => {
  it('returns the sentence window around the name or an alias', () => {
    const text = 'Before. Elena Vargas signed the minutes. After the vote.';
    const span = excerptAround(text, 'Elena Vargas');
    expect(span?.passage).toContain('signed the minutes');
    expect(text.slice(span!.start, span!.end)).toBe(span?.passage);
    expect(excerptAround('Anniversary', 'Ann')).toBeNull();
    const passages = evidencePassages([
      doc('letter-1', 'The chair, Vargas, Elena, signed the Harbor minutes yesterday.'),
      doc('other-2', 'No one of interest is named here.'),
    ], 'Elena Vargas', ['Vargas, Elena']);
    expect(passages.map((item) => item.docId)).toEqual(['letter-1']);
    expect(passages[0].passage).toContain('Harbor minutes');
    expect(passages[0].passage).toBe('The chair, Vargas, Elena, signed the Harbor minutes yesterday.'.slice(passages[0].start, passages[0].end));
  });
});
