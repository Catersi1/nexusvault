import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildEntityProfile } from './entityProfile';

function doc(partial: Partial<DocumentData> & Pick<DocumentData, 'id' | 'title' | 'textContent'>): DocumentData {
  return {
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: true,
    aiContext: '',
    manualContext: '',
    manualSummary: '',
    pagePreviews: [],
    entities: [],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
    ...partial,
  };
}

describe('buildEntityProfile', () => {
  it('collects documents, signals, and timeline rows across the vault', () => {
    const profile = buildEntityProfile([
      doc({
        id: 'letter-1',
        title: 'Harbor letter',
        textContent: 'Elena Vargas signed.',
        entities: [{ name: 'Elena Vargas', type: 'Person' }],
        manualSignals: [{ id: 's1', category: 'Person', value: 'Elena Vargas', bias: 'Neutral' }],
        timeline: [{ id: 't1', date: '2024-03-12', event: 'Elena Vargas signed the minutes' }],
      }),
      doc({
        id: 'other-2',
        title: 'Grocery list',
        textContent: 'Buy paper.',
      }),
    ], 'Elena Vargas');
    expect(profile.documents.map((item) => item.id)).toEqual(['letter-1']);
    expect(profile.signals[0].value).toBe('Elena Vargas');
    expect(profile.timeline[0].event).toContain('signed');
  });
});
