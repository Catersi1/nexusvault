import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../types';
import { filterVaultDocuments } from './vaultSearch';

function doc(partial: Partial<DocumentData> & Pick<DocumentData, 'id' | 'title'>): DocumentData {
  return {
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: '',
    manualSummary: '',
    pagePreviews: ['data:image/png;base64,NOTASEARCHHIT'],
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

const docs = [
  doc({ id: 'a', title: 'Intake form', textContent: 'The meeting was in March.' }),
  doc({
    id: 'b',
    title: 'Letter',
    entities: [{ name: 'Elena Vargas', type: 'Person' }],
    textContent: 'Signed by the chair.',
  }),
];

describe('filterVaultDocuments', () => {
  it('keeps vault-number lookup and matches text and entity names', () => {
    expect(filterVaultDocuments(docs, '').map((item) => item.id)).toEqual(['a', 'b']);
    expect(filterVaultDocuments(docs, '#2').map((item) => item.id)).toEqual(['b']);
    expect(filterVaultDocuments(docs, 'march').map((item) => item.id)).toEqual(['a']);
    expect(filterVaultDocuments(docs, 'elena vargas').map((item) => item.id)).toEqual(['b']);
    expect(filterVaultDocuments(docs, 'NOTASEARCHHIT')).toEqual([]);
  });
});
